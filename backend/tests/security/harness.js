'use strict';
// Loads the real app with every outbound integration replaced by a recording fake.
const Module = require('module');
const net = require('net');
const assert = require('assert');
const {AsyncLocalStorage} = require('async_hooks');
const path = require('path');
const crypto = require('crypto');
const {ENVIRONMENT: PHONE_ENVIRONMENT} = require('../fake_phone');

const root = path.resolve(__dirname, '../..');

if (!process.env.DATABASE_PORT || process.env.DATABASE_HOST !== '127.0.0.1') {
    throw new Error('Run these tests through tests/security/run.js (throwaway local database only)');
}

// Refuse any non-loopback connection.
const realConnect = net.Socket.prototype.connect;
net.Socket.prototype.connect = function (...args) {
    let opts = args[0];
    if (Array.isArray(opts)) opts = opts[0];
    const host = typeof opts === 'object' ? (opts.host || 'localhost') : (typeof args[1] === 'string' ? args[1] : 'localhost');
    if (!(typeof opts === 'object' && opts.path) && !['127.0.0.1', 'localhost', '::1'].includes(host)) {
        throw new Error(`Test attempted an outbound connection to ${host}`);
    }
    return realConnect.apply(this, args);
};

// Signature checks are the real Stripe code; everything that would reach Stripe is faked.
const realWebhooks = require('stripe')('sk_test_mock').webhooks;

const calls = [];
let handlers = {};

const TERMINAL = new Set(['create', 'retrieve', 'list', 'update', 'del', 'cancel', 'confirm', 'attach', 'detach',
    'createExternalAccount', 'deleteExternalAccount', 'createLoginLink', 'createUsageRecord', 'listUsageRecordSummaries',
    'search', 'send', 'sendEachForMulticast', 'upload']);

// A fake SDK: any property chain works, and every call is recorded under its dotted path.
function fake(name) {
    return new Proxy(function () {}, {
        get(_, prop) {
            if (prop === 'then' || typeof prop === 'symbol') return undefined;
            return fake(`${name}.${prop}`);
        },
        apply(_, __, args) {
            calls.push({name, args});
            if (name === 'stripe.webhooks.constructEvent') return realWebhooks.constructEvent(...args);
            if (handlers[name]) return handlers[name](...args);
            if (name === 'stripe.accounts.retrieve') {
                return Promise.resolve({id: args[0], charges_enabled: true, payouts_enabled: true,
                    details_submitted: true, capabilities: {card_payments: 'active', transfers: 'active'}});
            }
            const method = name.split('.').pop();
            if (TERMINAL.has(method)) {
                return Promise.resolve({id: `mock_${method}_${calls.length}`, data: [], status: 'succeeded', client_secret: 'mock_secret'});
            }
            return fake(name);
        },
        construct() {
            return fake(name);
        },
    });
}

const byName = {
    'dotenv': {config() {}},
    'stripe': () => fake('stripe'),
    'twilio': () => fake('twilio'),
    'mixpanel': {init: () => fake('mixpanel')},
    'rollbar': class { error() {} log() {} info() {} warn() {} debug() {} critical() {} },
    '@aws-sdk/client-s3': fake('aws'),
    '@aws-sdk/lib-storage': {Upload: class {
        constructor({params}) { this.params = params; }
        async done() {
            calls.push({name: 'aws.upload', args: [this.params]});
            return handlers['aws.upload'] ? handlers['aws.upload'](this.params) : {Location: 'https://bucket.test/mock.png'};
        }
    }},
    'firebase-admin/app': fake('firebase'),
    'firebase-admin/messaging': {getMessaging: () => fake('messaging')},
    'mailgun.js': class { client() { return fake('mailgun'); } },
    'verify-apple-id-token': {
        default: (args) => {
            calls.push({name: 'apple.verify', args: [args]});
            if (!handlers['apple.verify']) return Promise.reject(new Error('invalid token'));
            return handlers['apple.verify'](args);
        },
    },
};
byName['verify-apple-id-token'].verifyAppleToken = byName['verify-apple-id-token'].default;

const byFile = {
    [path.join(root, 'utils/push.js')]: {
        sendPush: async (...args) => {
            calls.push({name: 'push.sendPush', args});
            return handlers['push.sendPush'] ? handlers['push.sendPush'](...args) : args[1].map((token) => ({token, error: null}));
        },
    },
    [path.join(root, 'utils/mailer.js')]: {
        sendEmail: async (...args) => {
            calls.push({name: 'mail.send', args});
            return handlers['mail.send'] ? handlers['mail.send'](...args) : {};
        },
    },
};

const realLoad = Module._load;
Module._load = function (request, parent, isMain) {
    if (Object.prototype.hasOwnProperty.call(byName, request)) return byName[request];
    if (request.startsWith('.') && parent) {
        let resolved;
        try {
            resolved = Module._resolveFilename(request, parent, isMain);
        } catch {
            resolved = null;
        }
        if (resolved && byFile[resolved]) return byFile[resolved];
    }
    return realLoad.apply(this, arguments);
};

// Requests to the server under test are real; anything else is the app calling a provider.
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, options) => {
    if (String(url).startsWith('http://127.0.0.1:')) return realFetch(url, options);
    calls.push({name: 'fetch', args: [String(url), options]});
    if (!handlers.fetch) return {ok: false, status: 401, json: async () => ({error: 'invalid_token'})};
    return handlers.fetch(String(url), options);
};

process.env.STRIPE_SECRET = 'sk_test_mock';
process.env.STRIPE_WEBHOOK_SECRET_CONNECTED_ACC = 'whsec_test_mock';
// For development servers only: an event that is signed with it must not count here.
process.env.STRIPE_WEBHOOK_SECRET = 'whsec_development';
process.env.MAIL_DOMAIN = 'mail.test.invalid';
process.env.MAIL_USERNAME = 'test';
process.env.MAILGUN_API_KEY = 'mock';
Object.assign(process.env, PHONE_ENVIRONMENT);
process.env.KNEX_CONFIG_LOG = 'false';

if (!process.env.VERBOSE_TESTS) console.log = () => {};

const app = require(path.join(root, 'app.js'));
const knex = require(path.join(root, 'models/db.js'));
const redis = require(path.join(root, 'utils/redis.js')).getRedisClient();
const bcrypt = require('bcryptjs');

// Inside a transaction everything has to go through it: a query that takes another connection of
// the pool can wait for one forever (see pool.test.js), and does not see what was just written.
const insideTransaction = new AsyncLocalStorage();
const strayQueries = new Set();
const beginTransaction = knex.context.transaction;
knex.context.transaction = function (run, ...options) {
    return beginTransaction.call(this, (trx) => insideTransaction.run(true, () => run(trx)), ...options);
};
knex.on('query', ({sql, __knexTxId}) => {
    if (insideTransaction.getStore() && !__knexTxId) strayQueries.add(sql);
});

let server;
let baseUrl;

async function start() {
    await knex.migrate.latest({directory: path.join(root, 'migrations')});
    await new Promise((resolve) => { server = app.listen(0, '127.0.0.1', resolve); });
    baseUrl = `http://127.0.0.1:${server.address().port}`;
}

async function stop() {
    server.closeAllConnections();
    server.close();
    await knex.destroy();
    redis.disconnect();
    assert.deepStrictEqual([...strayQueries], [], 'queries of a transaction that did not go through it');
}

async function api(method, url, {token, body, headers = {}} = {}) {
    const h = {'content-type': 'application/json', ...headers};
    if (token) h.authorization = `Bearer ${token}`;
    const response = await fetch(baseUrl + url, {method, headers: h, body: body === undefined ? undefined : JSON.stringify(body)});
    const text = await response.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* not JSON */ }
    return {status: response.status, body: json, text, headers: response.headers};
}

const PASSWORD = 'Synthetic-Passw0rd!';
const passwordHash = bcrypt.hashSync(PASSWORD, 4);

async function insert(table, row) {
    const [result] = await knex(table).insert(row).returning('*');
    return result;
}

async function createUser(name, extra = {}) {
    const user = await insert('users', {
        full_name: name,
        email: `${name}@synthetic.test`,
        phone_number: `+1555${String(Math.floor(Math.random() * 1e7)).padStart(7, '0')}`,
        password: passwordHash,
        is_email_verified: true,
        ...extra,
    });
    const token = crypto.randomBytes(16).toString('hex');
    // Somebody who has just signed in. See signedInLongAgo.
    await knex('bearer_tokens').insert({token, user_id: user.id, created_at: new Date(), valid_until: Math.floor(Date.now() / 1000) + 3600});
    return {...user, token};
}

const signedInLongAgo = ({token}) => knex('bearer_tokens').where({token}).update({created_at: new Date(Date.now() - 86400000)});

const ROLES = {
    owner: {is_owner: true},
    admin: {is_admin: true},
    manager: {is_manager: true},
    employee: {is_employee: true},
    customer: {is_customer: true},
};

async function createBusiness(key) {
    const owner = await createUser(`${key}_owner`, {is_root_user: true});
    const business = await insert('businesses', {
        user_id: owner.id,
        display_name: `Business ${key}`,
        industry: 'Barbershop', registration_type: 'company', company_legal_name: `Legal ${key}`,
        country: 'US', city: 'Test', zip: '00000', address1: '1 Test St',
        url_handle: `biz-${key}`,
        currency_code: 'usd',
        stripe_account_id: `acct_${key}`,
    });
    const users = {owner};
    for (const role of Object.keys(ROLES)) {
        if (role !== 'owner') users[role] = await createUser(`${key}_${role}`);
        await knex('user_businesses').insert({user_id: users[role].id, business_id: business.id, ...ROLES[role]});
    }
    const venue = await insert('venues', {business_id: business.id, display_name: `Venue ${key}`, address1: '1 Test St', city: 'Test', country: 'US', zip: '00000'});
    const service = await insert('services', {business_id: business.id, display_name: `Cut ${key}`, description: 'Synthetic', price_in_cents: 5000, duration_in_minutes: 60});
    const booking = await insert('bookings', {
        business_id: business.id, venue_id: venue.id, customer_id: users.customer.id,
        start_at: new Date(Date.now() + 86400000), end_at: new Date(Date.now() + 90000000),
        amount_in_cents: 5000, payment_method_type: 'card',
    });
    const bookingItem = await insert('booking_items', {
        booking_id: booking.id, business_id: business.id, venue_id: venue.id,
        service_id: service.id, employee_id: users.employee.id, duration_in_minutes: 60,
        start_at: booking.start_at, end_at: booking.end_at,
    });
    const paymentMethod = await insert('payment_methods', {
        business_id: business.id, user_id: users.customer.id, last_digits: '4242',
        payment_method_type: 'card', stripe_payment_method_id: `pm_${key}`, stripe_customer_id: `cus_${key}`,
    });
    const transaction = await insert('transactions', {
        business_id: business.id, user_id: users.customer.id, booking_id: booking.id,
        payment_method_id: paymentMethod.id, amount_in_cents: 5000, payment_method_type: 'card',
    });
    return {business, venue, service, booking, bookingItem, paymentMethod, transaction, ...users};
}

// Reviews are for appointments that are over; the seeded one is tomorrow.
const finishBooking = ({id}) => knex('bookings').where({id})
    .update({start_at: new Date(Date.now() - 7200000), end_at: new Date(Date.now() - 3600000)});

// Delivery goes on after the response: waits until everybody has a result.
async function waitForDelivery(id) {
    for (let i = 0; i < 600; i++) {
        const open = await knex('notification_users').where({notification_id: id, is_sent: false, is_failed: false}).first();
        if (!open) return knex('notifications').where({id}).first();
        await new Promise((resolve) => setTimeout(resolve, 50));
    }
    throw new Error('The notification was not delivered');
}

async function reset() {
    const {rows} = await knex.raw("select tablename from pg_tables where schemaname='public' and tablename not like 'knex%'");
    await knex.raw(`truncate ${rows.map((r) => `"${r.tablename}"`).join(',')} restart identity cascade`);
    await redis.flushall();
    calls.length = 0;
    handlers = {};
}

// Two unrelated businesses, each with one user per role.
async function seed() {
    await reset();
    const a = await createBusiness('a');
    const b = await createBusiness('b');
    const outsider = await createUser('outsider');
    return {a, b, outsider};
}

module.exports = {
    start, stop, seed, reset, waitForDelivery, finishBooking, signedInLongAgo, api, url: () => baseUrl, knex, insert, createUser, calls, PASSWORD,
    signWebhook: (payload, secret = 'whsec_test_mock') => realWebhooks.generateTestHeaderString({payload, secret}),
    on(name, handler) { handlers[name] = handler; },
    called(prefix) { return calls.filter((c) => c.name.startsWith(prefix)); },
};
