'use strict';
// The real API for the client integration tests, on a throwaway database and with fake
// providers (see ../security/harness.js). A second server prepares data and tells what
// was sent to the providers; clients use it only for what a person would do elsewhere,
// such as reading their email.
const http = require('http');

process.env.API_PREFIX = '/api/v1';
const h = require('../security/harness');
const {world, addSchedule} = require('../booking/fixtures');
const fakeStripe = require('../fake_stripe');
const {ENVIRONMENT, fakePhone} = require('../fake_phone');
const {expireUnpaid} = require('../../models/bookings/expiry');

// The providers are faked, but the server has to know them as configured.
const SERVICES = {MAILGUN_API_KEY: 'mock', STRIPE_SECRET: 'sk_test_mock', S3_BUCKET: 'mock', FIREBASE_SERVICE_ACCOUNT_PATH: 'mock',
    ...ENVIRONMENT};
Object.assign(process.env, SERVICES);

let stripe;
let phone;
let current;

// An empty calendar in business a, which has a venue, two services and staff on duty;
// business b has a booking of its own.
async function reset() {
    Object.assign(process.env, SERVICES);
    const w = await world();
    current = w;
    const {a, b} = {a: w, b: w.other};
    await h.knex('businesses').update({currency_symbol: '$', stripe_card_payments_enabled: true, stripe_charges_enabled: true});
    // The app asks customers for a proven phone number before they book.
    await h.knex('users').where({id: a.customer.id}).update({phone_number: '+12025550143', is_phone_verified: true});
    await h.insert('stripe_customers', {business_id: a.business.id, user_id: a.customer.id,
        stripe_account_id: 'acct_a', stripe_customer_id: 'cus_a'});
    const foreignBooking = await h.insert('bookings', {business_id: b.business.id, venue_id: b.venue.id,
        customer_id: b.customer.id, start_at: new Date(Date.now() + 86400000), end_at: new Date(Date.now() + 90000000),
        amount_in_cents: 5000, payment_method_type: 'cash'});
    stripe = fakeStripe(h);
    phone = fakePhone(h);
    const ids = (world) => Object.fromEntries(
        ['business', 'venue', 'service', 'short', 'owner', 'admin', 'manager', 'employee', 'customer', 'paymentMethod']
            .filter((name) => world[name]).map((name) => [name, world[name].id]));
    return {password: h.PASSWORD, a: ids(a), b: {...ids(b), booking: foreignBooking.id}};
}

async function declineCards() {
    stripe.behaviour.card = 'declined';
    return {};
}

// The bank wants every payment approved by the customer.
async function askBank() {
    stripe.behaviour.card = 'asks';
    return {};
}

async function approvePayments() {
    for (const {id, status} of stripe.intents.values()) if (status === 'requires_action') stripe.approve(id);
    return {};
}

// A second employee, who does the same as the first.
async function hire() {
    const {business, venue, service, short} = current;
    const colleague = await h.createUser('a_colleague');
    const link = {business_id: business.id, user_id: colleague.id};
    await h.insert('user_businesses', {...link, is_employee: true});
    await h.insert('user_venues', {...link, venue_id: venue.id});
    for (const {id} of [service, short]) {
        await h.insert('user_services', {business_id: business.id, employee_id: colleague.id, service_id: id});
    }
    await addSchedule(current, colleague, venue, ['09:00', '17:00']);
    return {id: colleague.id};
}

// Upcoming bookings of the customer in business a, one a day, and one that is over.
async function fillCalendar() {
    const {business, venue, service, employee, customer} = current;
    for (let i = -1; i < 60; i++) {
        const start = new Date(Date.now() + (i < 0 ? -2 : i + 1) * 86400000);
        const times = {start_at: start, end_at: new Date(start.getTime() + 3600000)};
        const common = {business_id: business.id, venue_id: venue.id, ...times};
        const booking = await h.insert('bookings', {...common, customer_id: customer.id, amount_in_cents: 5000, payment_method_type: 'cash'});
        await h.insert('booking_items', {...common, booking_id: booking.id, service_id: service.id, employee_id: employee.id, duration_in_minutes: 60});
    }
    return {};
}

// An installation that sends emails but no text messages.
async function disableSms() {
    for (const name of Object.keys(ENVIRONMENT)) delete process.env[name];
    return {};
}

// What Cloudflare's widget hands out once somebody has passed the security check.
async function passSecurityCheck() {
    return {token: phone.pass()};
}

// An installation without the optional services.
async function disableServices() {
    for (const name of Object.keys(SERVICES)) delete process.env[name];
    return {};
}

// Somebody gives every payment back in the Stripe dashboard.
async function refundInDashboard() {
    for (const {id, status} of stripe.intents.values()) if (status === 'succeeded') stripe.refundInDashboard(id);
    return {};
}

// A service costs more from now on.
async function raisePrices() {
    await h.knex('services').increment('price_in_cents', 1000);
    return {};
}

async function refuseCash() {
    await h.knex('businesses').update({is_cash_payments_available: false});
    return {};
}

// Stripe reports a charge some time after the payment; only then it counts as cleared.
async function sendStripeEvents() {
    for (const body of stripe.events.splice(0)) {
        const res = await h.api('POST', '/api/v1/stripe/connect', {body, headers: {'stripe-signature': h.signWebhook(JSON.stringify(body))}});
        if (res.status !== 200) throw new Error(`${res.status} ${res.text}`);
    }
    return {};
}

// The customer app only receives notifications; they are written in the web app.
async function notifyCustomer() {
    const byName = async (name) => h.knex('users').where({full_name: name}).first('id');
    const owner = await byName('a_owner');
    const {token} = await h.knex('bearer_tokens').where({user_id: owner.id}).first();
    const {id} = await byName('a_customer');
    const res = await h.api('POST', '/api/v1/notifications', {token, body: {data: {attributes: {business_id: 1,
        user_ids: JSON.stringify([id]), push_title: 'Closed on Friday', push_message: 'See you on Monday',
        email_subject: 'Closed', email_body: 'See you on Monday', is_push: true, is_email: true}}}});
    if (res.status !== 201) throw new Error(res.text);
    return {};
}

// Everybody signed in yesterday.
async function ageSessions() {
    await h.knex('bearer_tokens').update({created_at: new Date(Date.now() - 86400000)});
    return {};
}

// The time to pay is over for every booking, and the server looks for such bookings.
async function expireBookings() {
    await h.knex('bookings').whereNotNull('payment_due_at').update({payment_due_at: new Date(Date.now() - 1000)});
    await expireUnpaid();
    return {};
}

const actions = {
    'POST /age-sessions': ageSessions,
    'POST /approve-payments': approvePayments,
    'POST /ask-bank': askBank,
    'POST /disable-services': disableServices,
    'POST /disable-sms': disableSms,
    'POST /expire-bookings': expireBookings,
    'POST /disable-card-capability': async () => {
        h.on('stripe.accounts.retrieve', async (id) => ({id, charges_enabled: false}));
        return {};
    },
    'POST /expire-sessions': async () => {
        await h.knex('bearer_tokens').update({valid_until: Math.floor(Date.now() / 1000) - 1});
        return {};
    },
    'POST /fill-calendar': fillCalendar,
    'POST /hire': hire,
    'POST /raise-prices': raisePrices,
    'POST /refund-in-dashboard': refundInDashboard,
    'POST /refuse-cash': refuseCash,
    'POST /reset': reset,
    'POST /decline-cards': declineCards,
    'POST /security-token': passSecurityCheck,
    'POST /stripe-events': sendStripeEvents,
    'POST /notify-customer': notifyCustomer,
    // Every message so far, oldest first.
    'GET /mail': async () => h.called('mail.send').map(({args: [message]}) => message),
    'GET /push': async () => h.called('push.sendPush').map(({args: [, tokens, title, body]}) => ({tokens, title, body})),
};

const control = http.createServer(async (req, res) => {
    // The web tests call this from a page on another port.
    const headers = {'access-control-allow-origin': '*', 'content-type': 'application/json'};
    const action = actions[`${req.method} ${req.url}`];
    try {
        const result = action && await action();
        res.writeHead(action ? 200 : 404, headers).end(JSON.stringify(result ?? null));
    } catch (err) {
        console.error(err);
        res.writeHead(500, headers).end(JSON.stringify({error: err.message}));
    }
});

h.start().then(async () => {
    await new Promise((resolve) => { control.listen(0, '127.0.0.1', resolve); });
    process.send({api: h.url(), control: `http://127.0.0.1:${control.address().port}`});
});
process.on('disconnect', () => process.exit());
