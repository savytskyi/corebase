'use strict';
// A booking of business a that its customer pays by card, and Stripe's events about it.
const assert = require('node:assert');
const h = require('./harness');
const fakeStripe = require('../fake_stripe');

const PRICE = 5000;

async function setup() {
    const w = await h.seed();
    // The seeded payment record would count as an earlier payment.
    await h.knex('transactions').del();
    // Saving a card creates this link to the Stripe customer; the seed skips it.
    await h.insert('stripe_customers', {business_id: w.a.business.id, user_id: w.a.customer.id,
        stripe_account_id: 'acct_a', stripe_customer_id: 'cus_a'});
    const {a} = w;

    const post = (actor, url, body) => h.api('POST', url, {token: actor.token, body});
    const createIntent = (actor = a.customer, extra = {}) => post(actor, `/payment-methods/${a.paymentMethod.id}/stripe-create-payment-intent`,
        {payment_method_id: 'pm_a', business_id: a.business.id, booking_id: a.booking.id, amount_in_cents: PRICE, ...extra});
    const confirm = (intentId, actor = a.customer) => post(actor, `/payment-methods/${a.paymentMethod.id}/stripe-confirm-payment-intent`,
        {payment_intent_id: intentId, payment_method_id: 'pm_a', booking_id: a.booking.id, local_payment_method_id: a.paymentMethod.id, business_id: a.business.id});

    async function pay() {
        const {body, text} = await createIntent();
        assert.ok(body.id, text);
        const res = await confirm(body.id);
        assert.strictEqual(res.status, 200, res.text);
        return body.id;
    }

    let count = 0;
    function webhook(type, object, {account = 'acct_a', id = `evt_test_${++count}`, secret} = {}) {
        const event = {id, object: 'event', type, account, data: {object}};
        return h.api('POST', '/stripe/connect', {body: event, headers: {'stripe-signature': h.signWebhook(JSON.stringify(event), secret)}});
    }
    // Delivers events that the fake has collected.
    async function deliver(events) {
        for (const {type, data, id} of events) {
            const res = await webhook(type, data.object, {id});
            assert.strictEqual(res.status, 200, `${type}: ${res.text}`);
        }
    }

    return {
        ...w, post, createIntent, confirm, pay, webhook, deliver,
        rows: () => h.knex('transactions').orderBy('id'),
        booking: () => h.knex('bookings').where({id: a.booking.id}).first(),
        cancel: (actor = a.customer) => h.api('DELETE', `/bookings/${a.booking.id}`, {token: actor.token}),
        // Where the payment stands, as the clients are told.
        async state(actor = a.customer) {
            const res = await h.api('GET', `/bookings/${a.booking.id}`, {token: actor.token});
            return res.body.data.attributes.payment_state;
        },
    };
}

module.exports = {h, fakeStripe, setup, PRICE};
