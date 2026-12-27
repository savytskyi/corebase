'use strict';
const {test, before, after, beforeEach} = require('node:test');
const assert = require('node:assert/strict');
const {setTimeout: wait} = require('node:timers/promises');
const {h, fakeStripe, setup, PRICE} = require('./payment_fixtures');
const {patch, book, world, at, day, hours, itemAttributes} = require('../booking/fixtures');

let w;
before(h.start);
after(h.stop);
beforeEach(async () => { w = await setup(); });

const business = () => h.knex('businesses').where({id: w.a.business.id});
const businessPath = () => `/businesses/${w.a.business.id}`;
const bookingPath = () => `/bookings/${w.a.booking.id}`;

test('legacy JPY is readable but cannot be sent to Stripe for a new charge', async () => {
    await business().update({currency_code: 'JPY', currency_symbol: '¥', stripe_charges_enabled: true,
        stripe_card_payments_enabled: true});
    const result = await h.api('GET', businessPath() + '/main-details');
    assert.equal(result.body.data.attributes.currency_code, 'JPY');
    assert.equal(result.body.data.attributes.is_card_payments_available, false);
    const booking = await h.api('GET', bookingPath(), {token: w.a.customer.token});
    assert.equal(booking.body.data.attributes.amount_in_cents, 5000);
    const rejected = await w.createIntent();
    assert.equal(rejected.status, 400, rejected.text);
    assert.match(rejected.text, /unavailable in this currency/);
    const confirm = await w.confirm('pi_legacy');
    assert.equal(confirm.status, 400, confirm.text);
    assert.equal(h.called('stripe.').length, 0);
});

for (const currency of ['usd', 'eur']) {
    test(`a fractional ${currency} quote, charge and refund use identical minor units`, async () => {
        await business().update({currency_code: currency});
        await h.knex('bookings').where({id: w.a.booking.id}).update({amount_in_cents: 5027});
        const stripe = fakeStripe(h);
        const quote = await w.createIntent(w.a.customer, {amount_in_cents: 5027});
        assert.equal(quote.status, 200, quote.text);
        assert.equal(quote.body.amount, 5027);
        assert.equal(quote.body.currency, currency);
        const mutation = await patch(w.a.owner, businessPath(), {currency_code: 'GBP', currency_symbol: '£'});
        assert.equal(mutation.status, 409, mutation.text);
        assert.match(mutation.text, /Currency is locked/);
        const result = await w.confirm(quote.body.id);
        assert.equal(result.status, 200, result.text);
        assert.equal((await w.rows())[0].currency, currency);
        assert.equal((await w.cancel()).status, 204);
        assert.equal([...stripe.refunds.values()][0].amount, 5027);
        assert.equal((await w.rows())[0].currency, currency);
    });
}

async function blockedBy(pid) {
    for (let n = 0; n < 100; n++) {
        const {rows} = await h.knex.raw('select pid from pg_stat_activity where ? = any(pg_blocking_pids(pid))', [pid]);
        if (rows.length) return;
        await wait(10);
    }
    assert.fail('Expected a concurrent request to be waiting on the row lock');
}

function pendingMutation(table, id, update, during) {
    let waiting;
    return h.knex.transaction(async (trx) => {
        const {rows: [{pid}]} = await trx.raw('select pg_backend_pid() as pid');
        await trx(table).where({id}).forUpdate().first('id');
        await update(trx);
        // Keep the request and its DB queries outside the lock holder's transaction context.
        waiting = outside.runInAsyncScope(during);
        await blockedByOutsideTransaction(pid);
    }).then(() => waiting);
}

// The lock test's poll is an independent PostgreSQL connection.
const {AsyncResource} = require('node:async_hooks');
const outside = new AsyncResource('release-integrity test');
const blockedByOutsideTransaction = (pid) => outside.runInAsyncScope(() => blockedBy(pid));

test('a concurrent service insert locks business currency before its price commits', async () => {
    const row = await h.insert('businesses', {...w.a.business, id: undefined, url_handle: 'new-shop'});
    const response = await pendingMutation('businesses', row.id, (trx) =>
        trx('services').insert({business_id: row.id, display_name: 'Service', description: '', price_in_cents: 1200}),
    () => patch(w.a.owner, `/businesses/${row.id}`, {currency_code: 'GBP'}));
    assert.equal(response.status, 409, response.text);
});

test('first service creation waits for a concurrent business currency writer', async () => {
    const row = await h.insert('businesses', {...w.a.business, id: undefined, url_handle: 'new-shop'});
    const create = () => h.api('POST', '/services', {token: w.a.owner.token, body: {data: {attributes: {
        business_id: row.id, display_name: 'Service', description: 'Test', price_in_cents: 1200,
    }}}});
    const response = await pendingMutation('businesses', row.id, (trx) =>
        trx('businesses').where({id: row.id}).update({currency_code: 'GBP'}), create);
    assert.equal(response.status, 409, response.text);
    assert.match(response.text, /Currency changed/);
    assert.equal((await create()).status, 201);
    assert.equal((await h.knex('businesses').where({id: row.id}).first()).currency_code, 'GBP');
    assert.equal((await patch(w.a.owner, `/businesses/${row.id}`, {currency_code: 'USD'})).status, 409);
});

const providerAccount = (enabled) => ({id: 'acct_a', charges_enabled: enabled, payouts_enabled: enabled,
    details_submitted: true, capabilities: {card_payments: enabled ? 'active' : 'inactive', transfers: 'active'}});

test('current charge capability gates booking and checkout while refund and recovery still work', async () => {
    const stripe = fakeStripe(h);
    let account = providerAccount(true);
    h.on('stripe.accounts.retrieve', async () => account);
    await business().update({is_cash_payments_available: false});
    const intent = await w.pay();
    account = providerAccount(false);
    h.on('stripe.accounts.retrieve', async () => account);
    assert.equal((await w.webhook('account.updated', account, {id: 'evt_new'})).status, 200);
    assert.equal((await w.webhook('account.updated', providerAccount(true), {id: 'evt_old'})).status, 200);
    const reads = h.called('stripe.accounts.retrieve').length;
    assert.equal((await w.webhook('account.updated', providerAccount(true), {id: 'evt_old'})).status, 200);
    assert.equal(h.called('stripe.accounts.retrieve').length, reads);
    assert.equal((await business().first()).stripe_account_verified, false);
    assert.equal((await w.createIntent()).status, 409);
    assert.equal((await w.confirm(intent)).status, 200, 'a completed payment can be reconciled');
    assert.equal((await w.cancel()).status, 204);
    assert.equal(stripe.refunds.size, 1);
    account = providerAccount(true);
    assert.equal((await w.webhook('account.updated', account)).status, 200);
    assert.equal((await business().first()).stripe_account_verified, true);
});

test('card-only businesses refuse new bookings when Stripe capability is lost', async () => {
    const a = await world();
    let account = providerAccount(false);
    h.on('stripe.accounts.retrieve', async () => account);
    await h.knex('businesses').where({id: a.business.id}).update({is_cash_payments_available: false});
    const card = () => book(a, at(day(), '10:00'), {attributes: {payment_method_type: 'card'}});
    assert.equal((await card()).status, 409);
    assert.equal((await book(a, at(day(), '10:00'))).status, 400);
    account = providerAccount(true);
    assert.equal((await card()).status, 201);
});

test('a concurrent stale account read cannot overwrite a committed capability loss', async () => {
    let hold, ready;
    const pending = new Promise((resolve) => { ready = resolve; });
    const slow = new Promise((resolve) => { hold = resolve; });
    h.on('stripe.accounts.retrieve', () => { ready(); return slow; });
    const first = w.webhook('account.updated', providerAccount(true), {id: 'evt_slow'});
    await pending;
    h.on('stripe.accounts.retrieve', async () => providerAccount(false));
    try {
        assert.equal((await w.webhook('account.updated', providerAccount(false))).status, 200);
    } finally {
        hold(providerAccount(true));
    }
    assert.equal((await first).status, 503);
    assert.equal((await w.webhook('account.updated', providerAccount(true), {id: 'evt_slow'})).status, 200);
    assert.equal((await business().first()).stripe_account_verified, false);
});

test('a customer cannot cancel after reassignment commits while cancellation waits', async () => {
    const original = w.a.booking;
    const result = await pendingMutation('bookings', original.id, (trx) =>
        trx('bookings').where({id: original.id}).update({customer_id: w.a.manager.id}), () => w.cancel());
    assert.equal(result.status, 403, result.text);
    assert.equal((await w.booking()).customer_id, w.a.manager.id);
    assert.equal((await w.booking()).cancelled_at, null);
    assert.equal(h.called('stripe.refunds').length, 0);
});

test('incomplete installation configuration stops new card work while existing payments reconcile and refund', async () => {
    const {a} = w;
    const stripe = fakeStripe(h);
    const paid = await w.pay();
    const before = h.called('stripe.paymentIntents.confirm').length;
    await business().update({stripe_charges_enabled: true, stripe_card_payments_enabled: true});
    const webhook = process.env.STRIPE_WEBHOOK_SECRET_CONNECTED_ACC;
    delete process.env.STRIPE_WEBHOOK_SECRET_CONNECTED_ACC;
    try {
        assert.equal((await h.api('GET', '/features')).body.data.card_payments, false);
        const info = await h.api('GET', businessPath() + '/main-details');
        assert.equal(info.body.data.attributes.is_card_payments_available, false);
        const disableCash = await patch(a.owner, businessPath(), {is_cash_payments_available: false});
        assert.equal(disableCash.status, 400, disableCash.text);
        assert.match(disableCash.body.error, /connected-account webhook/);
        const fresh = await w.createIntent();
        assert.equal(fresh.status, 400, fresh.text);
        assert.equal(h.called('stripe.paymentIntents.create').length, 1);
        assert.equal((await w.confirm(paid)).status, 200);
        assert.equal(h.called('stripe.paymentIntents.confirm').length, before);
        assert.equal((await w.cancel()).status, 204);
        assert.equal(stripe.refunds.size, 1);
    } finally {
        process.env.STRIPE_WEBHOOK_SECRET_CONNECTED_ACC = webhook;
    }
});

test('a queued booking edit cannot restore card payment without checking current readiness', async () => {
    const webhook = process.env.STRIPE_WEBHOOK_SECRET_CONNECTED_ACC;
    delete process.env.STRIPE_WEBHOOK_SECRET_CONNECTED_ACC;
    try {
        const response = await pendingMutation('bookings', w.a.booking.id, (trx) =>
            trx('bookings').where({id: w.a.booking.id}).update({payment_method_type: 'cash'}),
        () => patch(w.a.owner, bookingPath(), {payment_method_type: 'card'}));
        assert.equal(response.status, 409, response.text);
        assert.match(response.body.error, /payment method changed/i);
        assert.equal((await w.booking()).payment_method_type, 'cash');
    } finally {
        process.env.STRIPE_WEBHOOK_SECRET_CONNECTED_ACC = webhook;
    }
});

test('a queued cash switch rechecks the current price before bypassing a card-only policy', async () => {
    await business().update({is_cash_payments_available: false});
    await h.knex('bookings').where({id: w.a.booking.id}).update({amount_in_cents: 0});
    const response = await pendingMutation('bookings', w.a.booking.id, (trx) =>
        trx('bookings').where({id: w.a.booking.id}).update({amount_in_cents: PRICE}),
    () => patch(w.a.customer, bookingPath(), {payment_method_type: 'cash'}));
    assert.equal(response.status, 400, response.text);
    assert.match(response.body.error, /does not accept cash/i);
    assert.equal((await w.booking()).payment_method_type, 'card');
});

test('a refund claim blocks edits across parent, item and settlement entry points', async () => {
    const {a} = w;
    const stripe = fakeStripe(h);
    const intent = await w.pay();
    const business_id = a.business.id;
    const venue_id = a.venue.id;
    const employee_id = a.employee.id;
    const free = await h.insert('services', {business_id, display_name: 'Free service', description: 'Optional', price_in_cents: 0, duration_in_minutes: 30});
    await h.insert('user_venues', {business_id, user_id: employee_id, venue_id});
    await h.insert('employee_schedules', {business_id, venue_id, employee_id, ...hours(['00:00', '00:00'])});
    for (const service_id of [a.service.id, free.id]) {
        await h.insert('user_services', {business_id, employee_id, service_id});
        await h.insert('service_venues', {business_id, venue_id, service_id});
    }
    const add = (time) => h.api('POST', '/booking-items', {token: a.owner.token, body: {data: {attributes: {
        booking_id: a.booking.id, ...itemAttributes(a, at(day(), time), {service: free}),
    }}}});
    const extra = await add('14:00');
    assert.equal(extra.status, 201, extra.text);
    const items = () => h.knex('booking_items').where({booking_id: a.booking.id}).orderBy('id');
    const before = await items();
    const nextStart = at(day(), '11:00');
    const cashReceipt = () => h.api('POST', '/transactions', {token: a.owner.token, body: {data: {attributes: {
        business_id, booking_id: a.booking.id, payment_method_type: 'cash',
    }}}});
    const mutations = {
        reassignment: () => patch(a.owner, bookingPath(), {customer_id: a.manager.id}),
        comments: () => patch(a.customer, bookingPath(), {comments: 'changed'}),
        reschedule: () => patch(a.owner, bookingPath(), {start_at: nextStart}),
        'parent item replacement': () => h.api('PUT', bookingPath(), {token: a.owner.token, body: {data: {
            attributes: {},
            booking_items: [{data: {id: a.bookingItem.id, attributes: itemAttributes(a, nextStart)}}],
        }}}),
        'item timing': () => patch(a.owner, `/booking-items/${a.bookingItem.id}`, {start_at: nextStart}),
        'item comments': () => patch(a.customer, `/booking-items/${a.bookingItem.id}`, {comments: 'changed'}),
        'free item addition': () => add('15:00'),
        'free item deletion': () => h.api('DELETE', `/booking-items/${extra.body.data.id}`, {token: a.owner.token}),
        'new cash receipt': cashReceipt,
        'new card intent': () => w.createIntent(),
    };
    const held = stripe.hold('refunds.create', {before: true});
    const cancel = w.cancel();
    await held.reached;
    try {
        assert.ok((await w.booking()).cancellation_attempt);
        for (const [name, mutate] of Object.entries(mutations)) {
            const result = await mutate();
            assert.equal(result.status, 409, `${name}: ${result.text}`);
            assert.match(result.body.error, /cancellation is in progress/i, name);
        }
        assert.deepEqual(await items(), before);
    } finally {
        held.release();
    }
    assert.equal((await cancel).status, 204);
    assert.equal((await w.booking()).customer_id, w.a.customer.id);
    assert.equal((await w.rows())[0].stripe_payment_intent_id, intent);
    assert.equal(stripe.refunds.size, 1);
    assert.equal((await mutations.reassignment()).status, 409);
});
