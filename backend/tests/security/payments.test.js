'use strict';
// Payment failures, duplicate requests, webhook retries, refunds and optional Stripe.
const test = require('node:test');
const assert = require('node:assert');
const {h, fakeStripe, setup} = require('./payment_fixtures');

let w;
test.before(async () => { await h.start(); });
test.beforeEach(async () => { w = await setup(); });
test.after(h.stop);

const post = (...args) => w.post(...args);
const createIntent = (...args) => w.createIntent(...args);
const confirm = (...args) => w.confirm(...args);
const pay = () => w.pay();
const webhook = (...args) => w.webhook(...args);
const rows = () => w.rows();
const booking = () => w.booking();
const cancel = (actor) => w.cancel(actor);
const confirms = () => h.called('stripe.paymentIntents.confirm').length;
const charge = (intent, extra = {}) => ({id: 'ch_1', payment_intent: intent, paid: true, status: 'succeeded',
    amount: 5000, currency: 'usd', receipt_url: 'https://stripe.invalid/r', ...extra});

test('failure: a declined card records nothing and another attempt works', async () => {
    const {behaviour} = fakeStripe(h, {card: 'declined'});
    const {body} = await createIntent();
    const declined = await confirm(body.id);
    assert.strictEqual(declined.status, 400);
    assert.match(declined.text, /Your card was declined/);
    assert.strictEqual((await rows()).length, 0);
    behaviour.card = 'succeeds';
    await pay();
    assert.strictEqual((await rows()).length, 1);
});

test('failure: a lost response after charging keeps the record and blocks a second charge', async () => {
    fakeStripe(h, {lose: ['paymentIntents.confirm']});
    const {body} = await createIntent();
    assert.strictEqual((await confirm(body.id)).status, 200);
    assert.deepStrictEqual((await rows()).map((r) => r.stripe_status), ['succeeded']);
    assert.strictEqual((await createIntent()).status, 409);
});

test('failure: an abandoned authentication is cancelled before a new attempt', async () => {
    const {intents} = fakeStripe(h, {card: 'asks'});
    const first = (await createIntent()).body.id;
    await confirm(first);
    const second = await createIntent();
    assert.strictEqual(second.status, 200, second.text);
    assert.strictEqual(intents.get(first).status, 'canceled');
    assert.notStrictEqual(second.body.id, first);
    assert.strictEqual((await rows()).length, 0);
});

test('authentication: asking again after the bank approved completes the same record', async () => {
    const stripe = fakeStripe(h, {card: 'asks'});
    const {body} = await createIntent();
    assert.strictEqual((await confirm(body.id)).body.status, 'requires_action');
    assert.strictEqual(await w.state(), 'unpaid');
    stripe.approve(body.id);
    assert.strictEqual((await confirm(body.id)).body.status, 'succeeded');
    assert.strictEqual(confirms(), 1);
    assert.strictEqual(await w.state(), 'processing');
    assert.deepStrictEqual((await rows()).map((r) => r.stripe_status), ['succeeded']);
});

test('a duplicate arriving after the claim but before the charge does not confirm again', async () => {
    const stripe = fakeStripe(h);
    const {body} = await createIntent();
    const held = stripe.hold('paymentIntents.confirm', {before: true});
    const first = confirm(body.id);
    await held.reached;
    let duplicate;
    try {
        duplicate = await confirm(body.id);
    } finally {
        held.release();
    }
    assert.strictEqual((await first).body.status, 'succeeded');
    assert.strictEqual(duplicate.body.status, 'requires_confirmation');
    assert.strictEqual((await confirm(body.id)).body.status, 'succeeded');
    assert.strictEqual(confirms(), 1);
    assert.deepStrictEqual((await rows()).map((row) => row.stripe_status), ['succeeded']);
});

test('duplicates: repeated and simultaneous requests charge once', async () => {
    fakeStripe(h);
    const [one, two] = [(await createIntent()).body.id, (await createIntent()).body.id];
    assert.strictEqual(one, two);
    await Promise.all([confirm(one), confirm(one), confirm(one)]);
    assert.strictEqual((await confirm(one)).status, 200);
    assert.strictEqual(confirms(), 1);
    assert.strictEqual((await rows()).length, 1);
    assert.strictEqual((await createIntent()).status, 409);
});

test('duplicates: two different intents for one booking can not both be charged', async () => {
    const {intents} = fakeStripe(h);
    const first = (await createIntent()).body.id;
    intents.set('pi_other', {...intents.get(first), id: 'pi_other'});
    await Promise.all([confirm(first), confirm('pi_other')]);
    assert.strictEqual(confirms(), 1);
    assert.strictEqual((await rows()).length, 1);
});

test('a booking paid in cash can not also be charged', async () => {
    fakeStripe(h);
    const res = await post(w.a.manager, '/transactions', {data: {attributes: {
        business_id: w.a.business.id, booking_id: w.a.booking.id, amount_in_cents: 1, payment_method_type: 'cash'}}});
    assert.strictEqual(res.status, 201, res.text);
    const [row] = await rows();
    assert.deepStrictEqual([row.amount_in_cents, row.currency], [5000, 'usd']);
    assert.strictEqual((await createIntent()).status, 409);
    assert.strictEqual((await cancel(w.a.customer)).status, 204);
    assert.strictEqual(h.called('stripe.refunds').length, 0);
});

test('webhooks: an unsigned or wrongly signed event changes nothing', async () => {
    fakeStripe(h);
    const intent = await pay();
    for (const secret of ['whsec_wrong', process.env.STRIPE_WEBHOOK_SECRET]) {
        assert.strictEqual((await webhook('charge.succeeded', charge(intent), {secret})).status, 400);
    }
    assert.strictEqual((await h.api('POST', '/stripe/connect', {body: {id: 'evt_x'}})).status, 400);
    assert.strictEqual((await rows())[0].stripe_cleared, false);
});

test('webhooks: a redelivered event is applied once', async () => {
    fakeStripe(h);
    const intent = await pay();
    assert.strictEqual((await webhook('charge.succeeded', charge(intent), {id: 'evt_same'})).status, 200);
    const [first] = await rows();
    assert.strictEqual(first.stripe_cleared, true);
    assert.strictEqual((await webhook('charge.succeeded', charge(intent, {receipt_url: 'changed'}), {id: 'evt_same'})).status, 200);
    assert.deepStrictEqual((await rows())[0], first);
    assert.strictEqual((await h.knex('stripe_events')).length, 1);
});

test('webhooks: a failed delivery is not marked as handled, so the retry applies it', async () => {
    fakeStripe(h);
    const intent = await pay();
    await h.knex.raw('alter table transactions add constraint boom check (stripe_cleared is not true) not valid');
    try {
        assert.strictEqual((await webhook('charge.succeeded', charge(intent), {id: 'evt_retry'})).status, 500);
        assert.strictEqual((await h.knex('stripe_events')).length, 0);
    } finally {
        await h.knex.raw('alter table transactions drop constraint boom');
    }
    assert.strictEqual((await webhook('charge.succeeded', charge(intent), {id: 'evt_retry'})).status, 200);
    assert.strictEqual((await rows())[0].stripe_cleared, true);
});

test('webhooks: another business\'s account, or a wrong amount, can not mark a payment', async () => {
    fakeStripe(h);
    const intent = await pay();
    await webhook('charge.succeeded', charge(intent), {account: 'acct_b'});
    await webhook('charge.refunded', charge(intent, {refunded: true}), {account: 'acct_b'});
    await webhook('charge.succeeded', charge(intent, {amount: 1}));
    const [row] = await rows();
    assert.deepStrictEqual([row.stripe_cleared, row.stripe_status], [false, 'succeeded']);
});

test('webhooks: out of order events do not undo a refund or a cleared payment', async () => {
    const stripe = fakeStripe(h);
    const intent = await pay();
    stripe.refundInDashboard(intent);
    await webhook('charge.refunded', charge(intent, {refunded: true}));
    await webhook('charge.succeeded', charge(intent));
    await webhook('payment_intent.payment_failed', {id: intent});
    assert.strictEqual((await rows())[0].stripe_status, 'refunded');
});

test('webhooks: account.updated stores verification from the fields Stripe sends', async () => {
    const account = {id: 'acct_a', charges_enabled: true, payouts_enabled: true, details_submitted: true,
        capabilities: {card_payments: 'active', transfers: 'active'}};
    await webhook('account.updated', account);
    await webhook('account.updated', account);
    assert.strictEqual((await h.knex('businesses').where({id: w.a.business.id}).first()).stripe_account_verified, true);
    assert.strictEqual(h.called('mail.send').length, 1);
});

test('refunds: only the customer or management of that business', async () => {
    fakeStripe(h);
    await pay();
    for (const actor of [w.b.owner, w.b.customer, w.outsider, w.a.employee]) await cancel(actor);
    assert.strictEqual(h.called('stripe.refunds').length, 0);
    assert.strictEqual((await booking()).cancelled_at, null);
    assert.strictEqual((await cancel(w.a.manager)).status, 204);
    const [refund] = h.called('stripe.refunds.create');
    assert.strictEqual(refund.args[1].stripeAccount, 'acct_a');
    assert.ok(refund.args[1].idempotencyKey);
});

test('refunds: a repeated cancellation refunds once', async () => {
    fakeStripe(h);
    await pay();
    await cancel(w.a.customer);
    assert.strictEqual((await cancel(w.a.customer)).status, 204);
    assert.strictEqual(h.called('stripe.refunds.create').length, 1);
    assert.strictEqual((await rows())[0].stripe_status, 'refunded');
});

test('refunds: a failed refund leaves the booking in place, and a retry succeeds', async () => {
    const {behaviour} = fakeStripe(h, {refund: 'refused'});
    await pay();
    assert.strictEqual((await cancel(w.a.owner)).status, 400);
    assert.strictEqual((await booking()).cancelled_at, null);
    behaviour.refund = 'pending';
    assert.strictEqual((await cancel(w.a.owner)).status, 204);
    assert.strictEqual((await booking()).stripe_refund_id, 're_1');
});

test('refunds: a customer can not take the money back after the appointment started', async () => {
    fakeStripe(h);
    await pay();
    await h.knex('bookings').where({id: w.a.booking.id}).update({start_at: new Date(Date.now() - 1000)});
    await cancel(w.a.customer);
    assert.strictEqual(h.called('stripe.refunds').length, 0);
    assert.strictEqual((await cancel(w.a.owner)).status, 204);
});

test('without Stripe: offline bookings work and card requests are refused', async () => {
    const secret = process.env.STRIPE_SECRET;
    delete process.env.STRIPE_SECRET;
    try {
        const {a} = w;
        const res = await h.api('GET', `/businesses/${a.business.id}`, {token: a.owner.token});
        assert.strictEqual(res.status, 200, res.text);
        assert.strictEqual((await createIntent()).status, 400);
        await post(a.owner, `/businesses/${a.business.id}/stripe-account`, {country_code: 'US'});
        await post(a.customer, `/businesses/${a.business.id}/stripe-create-setup-intent`, {});
        assert.deepStrictEqual(h.called('stripe.').map((c) => c.name), []);
        assert.strictEqual((await cancel(a.customer)).status, 204);
    } finally {
        process.env.STRIPE_SECRET = secret;
    }
});

test('a business without a Stripe account takes cash bookings only', async () => {
    const {a} = w;
    await h.knex('businesses').where({id: a.business.id}).update({stripe_account_id: null});
    const book = (type) => post(a.customer, '/bookings', {data: {
        attributes: {business_id: a.business.id, venue_id: a.venue.id, payment_method_type: type},
        booking_items: [{data: {attributes: {service_id: a.service.id, employee_id: a.employee.id, duration_in_minutes: 60,
            start_at: new Date(Date.now() + 7 * 86400000), end_at: new Date(Date.now() + 7 * 86400000 + 3600000)}}}],
    }});
    const card = await book('card');
    assert.strictEqual(card.status, 400);
    assert.match(card.text, /does not accept card payments/);
    assert.strictEqual((await createIntent()).status, 400);
});
