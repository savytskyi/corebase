'use strict';
// Refunds that fail, refunds made in the Stripe dashboard, and requests and events that cross
// each other. The fake behaves like Stripe in all of these: see ../fake_stripe.js.
const test = require('node:test');
const assert = require('node:assert');
const {h, fakeStripe, setup, PRICE} = require('./payment_fixtures');

let w;
test.before(async () => { await h.start(); });
test.beforeEach(async () => { w = await setup(); });
test.after(h.stop);

const status = async () => (await w.rows()).map((row) => row.stripe_status);
const refundKeys = () => h.called('stripe.refunds.create').map(({args}) => args[1].idempotencyKey);

// Paid, and reported by Stripe.
async function paid(options) {
    const stripe = fakeStripe(h, options);
    const intent = await w.pay();
    await w.deliver(stripe.events.splice(0));
    assert.strictEqual(await w.state(), 'paid');
    return {stripe, intent};
}

// ---- Failed refunds ----

test('a refund that failed later is made again, not taken from the saved response', async () => {
    const {stripe} = await paid({refund: 'pending'});
    assert.strictEqual((await w.cancel()).status, 204);
    assert.strictEqual(await w.state(), 'refund_pending');
    stripe.moveRefund('re_1', 'failed');
    await w.deliver(stripe.events.splice(0));
    assert.strictEqual(await w.state(), 'refund_failed');

    stripe.behaviour.refund = 'succeeded';
    assert.strictEqual((await w.cancel(w.a.owner)).status, 204);
    assert.deepStrictEqual([...stripe.refunds.values()].map((refund) => refund.status), ['failed', 'succeeded']);
    assert.strictEqual(new Set(refundKeys()).size, 2);
    assert.strictEqual(await w.state(), 'refunded');
    assert.strictEqual((await w.booking()).stripe_refund_id, 're_2');
});

test('a refund that failed is noticed without its event', async () => {
    const {stripe} = await paid({refund: 'pending'});
    await w.cancel();
    stripe.moveRefund('re_1', 'failed');
    // The new one fails at once.
    stripe.behaviour.refund = 'failed';
    const res = await w.cancel(w.a.owner);
    assert.strictEqual(res.status, 400);
    assert.match(res.text, /could not be refunded/);
    assert.strictEqual(await w.state(), 'refund_failed');
    assert.strictEqual(stripe.refunds.size, 2);
});

test('a refund that Stripe refused can be tried again within a day', async () => {
    const {stripe} = await paid({refund: 'refused'});
    for (let i = 0; i < 2; i++) {
        assert.strictEqual((await w.cancel()).status, 400);
        assert.strictEqual((await w.booking()).cancelled_at, null);
        assert.strictEqual(await w.state(), 'paid');
    }
    stripe.behaviour.refund = 'succeeded';
    assert.strictEqual((await w.cancel()).status, 204);
    assert.strictEqual(await w.state(), 'refunded');
    assert.strictEqual(stripe.refunds.size, 1);
});

test('a refund whose response was lost is found again and not repeated', async () => {
    const {stripe} = await paid({lose: ['refunds.create']});
    assert.strictEqual((await w.cancel()).status, 400);
    stripe.behaviour.lose = [];
    assert.strictEqual((await w.cancel()).status, 204);
    assert.strictEqual(stripe.refunds.size, 1);
    assert.strictEqual(await w.state(), 'refunded');
});

test('simultaneous cancellations refund once', async () => {
    const {stripe} = await paid();
    const held = stripe.hold('refunds.create');
    const first = w.cancel();
    await held.reached;
    // Stripe answers 409 for as long as the first request is running.
    const others = [w.cancel(), w.cancel(w.a.owner)];
    await new Promise((resolve) => { setTimeout(resolve, 60); });
    held.release();
    for (const res of await Promise.all([first, ...others])) assert.strictEqual(res.status, 204, res.text);
    assert.strictEqual(stripe.refunds.size, 1);
    assert.strictEqual(await w.state(), 'refunded');
});

// ---- Refunds in the dashboard ----

test('a refund made in the dashboard shows, and cancelling does not refund again', async () => {
    const {stripe, intent} = await paid();
    stripe.refundInDashboard(intent);
    await w.deliver(stripe.events.splice(0));
    assert.strictEqual(await w.state(), 'refunded');
    assert.strictEqual((await w.booking()).stripe_refund_id, 're_1');
    const listed = await h.api('GET', `/bookings?business_id=${w.a.business.id}&payment=paid`, {token: w.a.owner.token});
    assert.deepStrictEqual(listed.body.data, []);

    assert.strictEqual((await w.cancel()).status, 204);
    assert.strictEqual(await w.state(), 'refunded');
    assert.strictEqual(h.called('stripe.refunds.create').length, 0);
});

test('a dashboard refund that Stripe has not reported yet is found when cancelling', async () => {
    const {stripe, intent} = await paid();
    stripe.refundInDashboard(intent);
    assert.strictEqual((await w.cancel()).status, 204);
    assert.strictEqual(h.called('stripe.refunds.create').length, 0);
    assert.strictEqual(await w.state(), 'refunded');
});

test('partial refunds leave the booking paid, and cancelling returns the rest', async () => {
    const {stripe, intent} = await paid();
    stripe.refundInDashboard(intent, 2000);
    await w.deliver(stripe.events.splice(0));
    assert.strictEqual(await w.state(), 'paid');
    assert.strictEqual((await w.cancel()).status, 204);
    assert.deepStrictEqual([...stripe.refunds.values()].map(({amount}) => amount), [2000, PRICE - 2000]);
    assert.strictEqual(await w.state(), 'refunded');

    // Several of them add up, too.
    await w.deliver(stripe.events.splice(0));
    assert.strictEqual(await w.state(), 'refunded');
});

test('a refund in the dashboard that fails leaves an active booking paid', async () => {
    const {stripe, intent} = await paid();
    stripe.refundInDashboard(intent);
    stripe.moveRefund('re_1', 'failed');
    await w.deliver(stripe.events.splice(0));
    assert.strictEqual(await w.state(), 'paid');
    assert.strictEqual((await w.createIntent()).status, 409);
});

test('the events of a refund lead to the same result in every order, also when repeated', async () => {
    const {stripe, intent} = await paid();
    stripe.refundInDashboard(intent, undefined, 'pending');
    stripe.moveRefund('re_1', 'succeeded');
    stripe.moveRefund('re_1', 'failed');
    const events = stripe.events.splice(0);
    assert.strictEqual(events.length, 4);
    const orders = (list) => (list.length < 2 ? [list]
        : list.flatMap((event, i) => orders([...list.slice(0, i), ...list.slice(i + 1)]).map((rest) => [event, ...rest])));
    for (const order of orders(events)) {
        await h.knex('stripe_events').del();
        await h.knex('payment_refunds').del();
        await h.knex('transactions').update({stripe_status: 'succeeded'});
        await w.deliver([...order, order[0]]);
        assert.deepStrictEqual(await status(), ['refund_failed'], order.map(({type}) => type).join());
    }
});

test('simultaneous events of one refund do not get in each other\'s way', async () => {
    const {stripe, intent} = await paid();
    for (let i = 0; i < 5; i++) stripe.refundInDashboard(intent, PRICE / 5);
    const events = stripe.events.splice(0);
    await Promise.all(events.map((event) => w.deliver([event])));
    assert.strictEqual((await h.knex('payment_refunds')).length, 5);
    assert.strictEqual(await w.state(), 'refunded');
});

test('an event about a refund of another account changes nothing', async () => {
    const {stripe, intent} = await paid();
    stripe.refundInDashboard(intent);
    for (const {type, data} of stripe.events.splice(0)) await w.webhook(type, data.object, {account: 'acct_b'});
    assert.strictEqual(await w.state(), 'paid');
});

test('after a refund another payment is a new one, and the old one can not pass for it', async () => {
    const {stripe, intent} = await paid();
    stripe.refundInDashboard(intent);
    await w.deliver(stripe.events.splice(0));
    assert.strictEqual((await w.confirm(intent)).status, 409);
    const next = await w.pay();
    assert.notStrictEqual(next, intent);
    assert.strictEqual(await w.state(), 'processing');
});

// ---- Requests that cross each other ----

test('a payment confirmed while the booking is cancelled stays refunded', async () => {
    const stripe = fakeStripe(h);
    const {body} = await w.createIntent();
    // Stripe has charged the card, but its answer is still on its way.
    const held = stripe.hold('paymentIntents.confirm');
    const paying = w.confirm(body.id);
    await held.reached;
    assert.strictEqual((await w.cancel()).status, 204);
    held.release();
    const res = await paying;
    assert.strictEqual(res.status, 409, res.text);
    assert.deepStrictEqual(await status(), ['refunded']);
    await w.deliver(stripe.events.splice(0));
    assert.strictEqual(await w.state(), 'refunded');
    assert.strictEqual(stripe.refunds.size, 1);
});

test('a booking cancelled before Stripe charges the card is not charged', async () => {
    const stripe = fakeStripe(h);
    const {body} = await w.createIntent();
    const held = stripe.hold('paymentIntents.confirm', {before: true});
    const paying = w.confirm(body.id);
    await held.reached;
    assert.strictEqual((await w.cancel()).status, 204);
    held.release();
    assert.ok((await paying).status >= 400);
    assert.strictEqual(stripe.intents.get(body.id).status, 'canceled');
    assert.strictEqual(await w.state(), 'not_charged');
});

test('a card charged at the moment its payment is being cancelled is refunded', async () => {
    const stripe = fakeStripe(h, {card: 'asks'});
    const {body} = await w.createIntent();
    await w.confirm(body.id);
    const held = stripe.hold('paymentIntents.cancel', {before: true});
    const cancelling = w.cancel();
    await held.reached;
    stripe.approve(body.id);
    held.release();
    const res = await cancelling;
    assert.strictEqual(res.status, 204, res.text);
    assert.strictEqual(stripe.refunds.size, 1);
    assert.strictEqual(await w.state(), 'refunded');
});

test('a late answer does not undo what an event has reported', async () => {
    const stripe = fakeStripe(h, {card: 'asks'});
    const {body} = await w.createIntent();
    const held = stripe.hold('paymentIntents.confirm');
    const paying = w.confirm(body.id);
    await held.reached;
    stripe.approve(body.id);
    await w.deliver(stripe.events.splice(0));
    held.release();
    await paying;
    assert.deepStrictEqual(await status(), ['succeeded']);
    assert.strictEqual(await w.state(), 'paid');
});

test('cancelling many times while paying never leaves the business with the money', async () => {
    for (let round = 0; round < 8; round++) {
        w = await setup();
        const stripe = fakeStripe(h);
        const {body} = await w.createIntent();
        await Promise.all([w.confirm(body.id), w.cancel(), w.confirm(body.id), w.cancel(w.a.owner)]);
        await Promise.all(stripe.events.splice(0).map((event) => w.deliver([event])));
        assert.ok((await w.booking()).cancelled_at);
        const charged = stripe.intents.get(body.id).status === 'succeeded';
        assert.strictEqual(stripe.refunds.size, charged ? 1 : 0);
        assert.strictEqual(await w.state(), charged ? 'refunded' : 'not_charged');
    }
});

test('a payment that is still processing: the booking is not cancelled, and can be later', async () => {
    const stripe = fakeStripe(h, {card: 'processing'});
    const intent = await w.pay();
    assert.strictEqual(await w.state(), 'processing');
    assert.strictEqual((await w.cancel()).status, 409);
    assert.strictEqual((await w.booking()).cancelled_at, null);
    stripe.approve(intent);
    assert.strictEqual((await w.cancel()).status, 204);
    assert.strictEqual(await w.state(), 'refunded');
});

// ---- Cash ----

const setCash = (value) => h.knex('businesses').where({id: w.a.business.id}).update({is_cash_payments_available: value});
const patch = (actor, url, attributes) => h.api('PATCH', url, {token: actor.token, body: {data: {attributes}}});
const payInCash = (actor) => patch(actor, `/bookings/${w.a.booking.id}`, {payment_method_type: 'cash'});

test('a booking that is paid in cash is never charged to a card', async () => {
    const stripe = fakeStripe(h, {card: 'declined'});
    const {body} = await w.createIntent();
    await w.confirm(body.id);
    assert.strictEqual((await payInCash(w.a.customer)).status, 200);
    stripe.behaviour.card = 'succeeds';

    assert.strictEqual((await w.createIntent()).status, 409);
    const res = await w.confirm(body.id);
    assert.strictEqual(res.status, 409);
    assert.match(res.text, /paid in cash/);
    assert.strictEqual(await w.state(), 'cash');
    assert.strictEqual((await w.rows()).length, 0);
});

test('choosing cash and paying by card at the same time: one of them wins', async () => {
    for (let round = 0; round < 8; round++) {
        w = await setup();
        const stripe = fakeStripe(h);
        const {body} = await w.createIntent();
        const [paying, cash] = await Promise.all([w.confirm(body.id), payInCash(w.a.customer)]);
        const isCharged = stripe.intents.get(body.id).status === 'succeeded';
        assert.strictEqual(paying.status === 200, isCharged, paying.text);
        assert.strictEqual(cash.status === 200, !isCharged, cash.text);
        assert.strictEqual((await w.booking()).payment_method_type, isCharged ? 'card' : 'cash');
    }
});

function book(actor, type, extra = {}) {
    const {a} = w;
    const start = Date.now() + 7 * 86400000;
    return w.post(actor, '/bookings', {data: {
        attributes: {business_id: a.business.id, venue_id: a.venue.id, payment_method_type: type, ...extra},
        booking_items: [{data: {attributes: {service_id: a.service.id, employee_id: a.employee.id, duration_in_minutes: 60,
            start_at: new Date(start), end_at: new Date(start + 3600000)}}}],
    }});
}
// Whether the booking got past the payment rules: the seeded staff has no schedule.
const isRefused = (res) => /does not accept cash/.test(res.text);

test('customers can not choose cash where the business does not take it', async () => {
    fakeStripe(h);
    assert.ok(!isRefused(await book(w.a.customer, 'cash')));
    await setCash(false);
    const refused = await book(w.a.customer, 'cash');
    assert.strictEqual(refused.status, 400);
    assert.ok(isRefused(refused));
    assert.ok(!isRefused(await book(w.a.customer, 'card')));
    assert.ok(isRefused(await payInCash(w.a.customer)));
    assert.strictEqual((await w.booking()).payment_method_type, 'card');

    // Staff may agree on it, and what is free needs no payment.
    assert.ok(!isRefused(await book(w.a.employee, 'cash')));
    await h.knex('services').where({id: w.a.service.id}).update({price_in_cents: 0});
    assert.ok(!isRefused(await book(w.a.customer, 'cash')));
    assert.strictEqual((await payInCash(w.a.manager)).status, 200);
});

test('cash can only be turned off by a business that can take cards', async () => {
    const url = `/businesses/${w.a.business.id}`;
    const stored = () => h.knex('businesses').where({id: w.a.business.id}).first('is_cash_payments_available');
    h.on('stripe.accounts.retrieve', async (id) => ({id, charges_enabled: false}));
    assert.strictEqual((await patch(w.a.owner, url, {is_cash_payments_available: false})).status, 409);
    h.on('stripe.accounts.retrieve', async (id) => ({id, charges_enabled: true, capabilities: {card_payments: 'active'}}));
    assert.strictEqual((await patch(w.a.manager, url, {is_cash_payments_available: false})).status, 403);
    assert.strictEqual((await patch(w.a.owner, url, {is_cash_payments_available: false})).status, 200);
    assert.deepStrictEqual(await stored(), {is_cash_payments_available: false});
    // The form sends everything back, also when card payments have stopped working since.
    await h.knex('businesses').where({id: w.a.business.id}).update({stripe_account_verified: false});
    assert.strictEqual((await patch(w.a.owner, url, {is_cash_payments_available: false, city: 'X'})).status, 200);
    assert.strictEqual((await patch(w.a.owner, url, {is_cash_payments_available: null})).status, 200);
    assert.deepStrictEqual(await stored(), {is_cash_payments_available: false});
});

// ---- Price and payment methods ----

test('nobody is charged a price they have not seen', async () => {
    fakeStripe(h);
    await h.knex('bookings').where({id: w.a.booking.id}).update({amount_in_cents: 6000});
    const res = await w.createIntent();
    assert.strictEqual(res.status, 409);
    assert.match(res.text, /price of this booking has changed/);
    assert.strictEqual((await w.createIntent(w.a.customer, {amount_in_cents: undefined})).status, 400);
    assert.strictEqual(h.called('stripe.paymentIntents.create').length, 0);
    assert.strictEqual((await w.createIntent(w.a.customer, {amount_in_cents: 6000})).status, 200);
});

test('a price that changes between starting and confirming a payment is not charged', async () => {
    const stripe = fakeStripe(h);
    const {body} = await w.createIntent();
    assert.strictEqual((await patch(w.a.manager, `/bookings/${w.a.booking.id}`, {amount_in_cents: 6000})).status, 200);
    assert.ok((await w.confirm(body.id)).status >= 400);
    assert.strictEqual(stripe.intents.get(body.id).status, 'requires_confirmation');
});

test('only payment methods whose capabilities onboarding requests are used', async () => {
    // The fake refuses a type without its capability, as Stripe does.
    const {a} = w;
    await h.knex('businesses').where({id: a.business.id}).update({currency_code: 'eur', stripe_account_id: null});
    h.on('stripe.accounts.create', async () => ({id: 'acct_a'}));
    h.on('stripe.accountLinks.create', async () => ({url: 'https://connect.test'}));
    const onboarded = await w.post(a.owner, `/businesses/${a.business.id}/stripe-account`, {country_code: 'DE'});
    assert.strictEqual(onboarded.status, 200, onboarded.text);
    const [{args: [account]}] = h.called('stripe.accounts.create');
    fakeStripe(h, {capabilities: Object.keys(account.capabilities)});

    const setupIntent = await w.post(a.customer, `/businesses/${a.business.id}/stripe-create-setup-intent`, {});
    assert.strictEqual(setupIntent.status, 200, setupIntent.text);
    await w.pay();
    for (const name of ['setupIntents', 'paymentIntents']) {
        assert.deepStrictEqual(h.called(`stripe.${name}.create`)[0].args[0].payment_method_types, ['card']);
    }
});
