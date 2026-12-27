'use strict';
const test = require('node:test');
const assert = require('node:assert');
const h = require('./harness');

let w;
test.before(async () => { await h.start(); });
test.beforeEach(async () => { w = await h.seed(); });
test.after(h.stop);

const post = (actor, url, body) => h.api('POST', url, {token: actor.token, body});
const payout = (actor, business, extra = {}) => post(actor, '/payout-methods', {data: {attributes: {
    business_id: business.id, stripe_payout_method_token: 'btok_attacker', last_digits: '6789', account_holder_name: 'X',
    account_holder_type: 'individual', country: 'US', currency: 'usd', payment_method_type: 'iban', ...extra,
}}});

test('payouts: only owner or admin of that business can add a payout account', async () => {
    const {a, b, outsider} = w;
    for (const actor of [a.customer, a.employee, a.manager, b.owner, outsider]) await payout(actor, a.business);
    assert.strictEqual(h.called('stripe.accounts.createExternalAccount').length, 0);
    assert.strictEqual((await h.knex('payout_methods')).length, 0);
    const res = await payout(a.owner, a.business);
    assert.strictEqual(res.status, 201, res.text);
    assert.strictEqual(h.called('stripe.accounts.createExternalAccount')[0].args[0], 'acct_a');
});

test('payouts: stored accounts cannot be read, edited or deleted by others', async () => {
    const {a, b} = w;
    const pm = await h.insert('payout_methods', {business_id: a.business.id, user_id: a.owner.id, last_digits: '6789', account_holder_name: 'Holder A', account_holder_type: 'individual', country: 'US', currency: 'usd', payment_method_type: 'iban', stripe_external_account_id: 'ba_a'});
    for (const actor of [a.customer, a.manager, b.owner]) {
        assert.ok(!(await h.api('GET', `/payout-methods/${pm.id}`, {token: actor.token})).text.includes('Holder A'));
        await h.api('PATCH', `/payout-methods/${pm.id}`, {token: actor.token, body: {data: {attributes: {business_id: actor === b.owner ? b.business.id : a.business.id, account_holder_name: 'Mallory'}}}});
        await h.api('DELETE', `/payout-methods/${pm.id}`, {token: actor.token});
    }
    const after = await h.knex('payout_methods').where({id: pm.id}).first();
    assert.deepStrictEqual([after && after.account_holder_name, after && after.business_id], ['Holder A', a.business.id]);
});

test('Connect onboarding and card setup require the right role', async () => {
    const {a, b, outsider} = w;
    for (const actor of [a.customer, a.employee, a.manager, b.owner, outsider]) {
        await post(actor, `/businesses/${a.business.id}/stripe-account`, {country_code: 'US'});
    }
    for (const actor of [b.owner, outsider]) await post(actor, `/businesses/${a.business.id}/stripe-create-setup-intent`, {});
    assert.deepStrictEqual(h.called('stripe.').map((c) => c.name), []);
});

test('card setup on the business account is for its members only', async () => {
    const {a, b, outsider} = w;
    for (const actor of [b.owner, b.customer, outsider]) {
        await post(actor, `/businesses/${a.business.id}/stripe-create-setup-intent`, {stripe_connected_account_id: 'x'});
    }
    assert.deepStrictEqual(h.called('stripe.').map((c) => c.name), []);
});

const intent = (actor, body) => post(actor, `/payment-methods/${w.a.paymentMethod.id}/stripe-create-payment-intent`, {payment_method_id: 'pm_a', business_id: w.a.business.id, booking_id: w.a.booking.id, amount_in_cents: 5000, ...body});

test('payment intent: only for your own card and booking in that business', async () => {
    const {a, b, outsider} = w;
    for (const actor of [b.customer, b.owner, outsider, a.employee]) await intent(actor, {});
    await intent(a.customer, {payment_method_id: 'pm_b'});
    await intent(a.customer, {booking_id: b.booking.id});
    assert.strictEqual(h.called('stripe.paymentIntents.create').length, 0);
});

test('payment intent: amount and currency come from the database, whatever the client sends', async () => {
    const {a} = w;
    await intent(a.customer, {amount: 1, currency: 'jpy'});
    const [created] = h.called('stripe.paymentIntents.create');
    assert.ok(created, 'legitimate intent refused');
    assert.deepStrictEqual([created.args[0].amount, created.args[0].currency], [5000, 'usd']);
    assert.strictEqual(created.args[1].stripeAccount, 'acct_a');
    assert.ok(created.args[1].idempotencyKey);
});

const confirm = (actor, bookingId, extra = {}) => post(actor, `/payment-methods/1/stripe-confirm-payment-intent`, {
    payment_intent_id: 'pi_1', payment_method_id: 'pm_a', booking_id: bookingId, local_payment_method_id: w.a.paymentMethod.id, business_id: w.a.business.id, ...extra,
});
function stripeIntent(overrides = {}) {
    const base = {id: 'pi_1', amount: 5000, currency: 'usd', customer: 'cus_a', payment_method: 'pm_a', status: 'succeeded', charges: {data: []},
        metadata: {booking_id: String(w.a.booking.id)}, ...overrides};
    h.on('stripe.paymentIntents.retrieve', async () => base);
    h.on('stripe.paymentIntents.confirm', async () => base);
}

test('payment confirmation: must be your booking and match its price', async () => {
    const {a, b} = w;
    stripeIntent();
    await confirm(b.customer, a.booking.id);
    await confirm(a.customer, b.booking.id);
    stripeIntent({amount: 1});
    await confirm(a.customer, a.booking.id);
    stripeIntent({customer: 'cus_b'});
    await confirm(a.customer, a.booking.id);
    assert.strictEqual(h.called('stripe.paymentIntents.confirm').length, 0);
    assert.strictEqual((await h.knex('transactions')).length, 2);
});

test('payment confirmation: the legitimate payment is recorded once', async () => {
    const {a} = w;
    stripeIntent();
    const res = await confirm(a.customer, a.booking.id);
    assert.strictEqual(res.status, 200, res.text);
    assert.strictEqual(h.called('stripe.paymentIntents.confirm').length, 1);
    assert.strictEqual((await h.knex('transactions').where({booking_id: a.booking.id})).length, 2);
});

// ---- Recent sign-in ----

const storedPayout = (a) => h.insert('payout_methods', {business_id: a.business.id, user_id: a.owner.id, last_digits: '6789',
    account_holder_name: 'Holder A', account_holder_type: 'individual', country: 'US', currency: 'usd',
    payment_method_type: 'iban', stripe_external_account_id: 'ba_a'});
const refusedAsOld = (res, code = 'current_password_required') =>
    assert.deepStrictEqual([res.status, res.body?.code], [403, code], res.text);

// Every way to change where the money of a business goes.
const payoutChanges = ({business, owner}, id) => [
    (proof) => payout(owner, business, proof),
    (proof) => h.api('PATCH', `/payout-methods/${id}`, {token: owner.token, body: {data: {attributes: {account_holder_name: 'New', ...proof}}}}),
    (proof) => post(owner, `/businesses/${business.id}/stripe-account`, {country_code: 'US', ...proof}),
    (proof) => h.api('DELETE', `/payout-methods/${id}`, {token: owner.token, body: proof}),
];

test('payouts: an old session alone changes nothing, here or at Stripe', async () => {
    const {a} = w;
    const stored = await storedPayout(a);
    await h.signedInLongAgo(a.owner);
    for (const change of payoutChanges(a, stored.id)) {
        refusedAsOld(await change({}));
        refusedAsOld(await change({current_password: 'wrong'}));
    }
    assert.deepStrictEqual(await h.knex('payout_methods'), [stored]);
    assert.strictEqual(h.called('stripe.').length, 0);
    // Reading needs no more than a session.
    assert.strictEqual((await h.api('GET', `/payout-methods?business_id=${a.business.id}`, {token: a.owner.token})).status, 200);
});

test('payouts: the current password, or having just signed in, is enough', async () => {
    const {a} = w;
    for (const proof of [{}, {current_password: h.PASSWORD}]) {
        const {id} = await storedPayout(a);
        for (const change of payoutChanges(a, id)) {
            const res = await change(proof);
            assert.ok([200, 201, 204].includes(res.status), res.text);
            assert.ok(!res.text.includes(h.PASSWORD) && !res.text.includes('current_password'), res.text);
        }
        assert.strictEqual(await h.knex('payout_methods').where({id}).first(), undefined);
        await h.signedInLongAgo(a.owner);
    }
    assert.ok(!JSON.stringify(h.called('stripe.')).includes(h.PASSWORD));
});

test('payouts: somebody without a password signs in again, and passwords can not be guessed', async () => {
    const {a} = w;
    await h.signedInLongAgo(a.owner);
    const statuses = [];
    for (let i = 0; i < 12; i++) statuses.push((await payout(a.owner, a.business, {current_password: `guess${i}`})).status);
    assert.ok(statuses.includes(429), statuses.join());
    await h.knex('users').where({id: a.owner.id}).update({password: null});
    refusedAsOld(await payout(a.owner, a.business), 'sign_in_required');
    assert.strictEqual((await h.knex('payout_methods')).length, 0);
});

test('payouts: people without the role learn nothing about signing in again', async () => {
    const {a, b} = w;
    const stored = await storedPayout(a);
    for (const actor of [a.manager, b.owner]) {
        await h.signedInLongAgo(actor);
        for (const change of payoutChanges({...a, owner: actor}, stored.id)) {
            const res = await change({});
            assert.deepStrictEqual([res.status, res.body.code], [403, undefined], res.text);
        }
    }
});
