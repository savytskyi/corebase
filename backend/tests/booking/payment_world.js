'use strict';
// The bookable business of fixtures.js, whose customer has a card, with Stripe behind it.
const assert = require('node:assert');
const f = require('./fixtures');
const fakeStripe = require('../fake_stripe');
const {h} = f;

async function paymentWorld(options) {
    const w = await f.world();
    await h.insert('stripe_customers', {business_id: w.business.id, user_id: w.customer.id,
        stripe_account_id: 'acct_a', stripe_customer_id: 'cus_a'});
    const stripe = fakeStripe(h, options);
    const post = (url, body, actor = w.customer) => h.api('POST', url, {token: actor.token, body});
    const card = `/payment-methods/${w.paymentMethod.id}`;
    const common = (id) => ({payment_method_id: 'pm_a', business_id: w.business.id, booking_id: id});

    // Books a week ahead, to be paid by card.
    async function book(time = '10:00', {type = 'card', days = 7, ...extra} = {}) {
        const res = await f.book(w, f.at(f.day(days), time), {attributes: {payment_method_type: type}, ...extra});
        assert.strictEqual(res.status, 201, res.text);
        return res.body.data.attributes;
    }
    async function intentFor(id, amount = 5000) {
        const {body, text} = await post(`${card}/stripe-create-payment-intent`, {...common(id), amount_in_cents: amount});
        assert.ok(body?.id, text);
        return body.id;
    }
    const confirm = (id, intent) => post(`${card}/stripe-confirm-payment-intent`,
        {...common(id), payment_intent_id: intent, local_payment_method_id: w.paymentMethod.id});
    async function pay(id) {
        const intent = await intentFor(id);
        const res = await confirm(id, intent);
        assert.strictEqual(res.status, 200, res.text);
        return intent;
    }
    async function deliver() {
        for (const body of stripe.events.splice(0)) {
            const res = await h.api('POST', '/stripe/connect', {body, headers: {'stripe-signature': h.signWebhook(JSON.stringify(body))}});
            assert.strictEqual(res.status, 200, res.text);
        }
    }

    return {...w, stripe, post, book, intentFor, confirm, pay, deliver,
        row: (id) => h.knex('bookings').where({id}).first(),
        items: (id) => h.knex('booking_items').where({booking_id: id}).orderBy('id'),
        // Its time to pay is over.
        late: (...ids) => h.knex('bookings').whereIn('id', ids).update({payment_due_at: new Date(Date.now() - 1000)}),
        // It began an hour ago.
        begin: async (id) => {
            const times = {start_at: new Date(Date.now() - 3600000), end_at: new Date(Date.now() + 3600000)};
            await h.knex('bookings').where({id}).update(times);
            await h.knex('booking_items').where({booking_id: id}).update(times);
        },
        state: async (id) => (await h.api('GET', `/bookings/${id}`, {token: w.owner.token})).body.data.attributes.payment_state,
        cancel: (id, actor = w.customer) => h.api('DELETE', `/bookings/${id}`, {token: actor.token}),
        change: (id, attributes, actor = w.manager) => f.patch(actor, `/bookings/${id}`, attributes),
    };
}

// Holds the lock of a row while `started` begins, which has to wait for it. `work` runs before the
// lock is released. Resolves with the result of `started`.
async function whileLocked(table, id, work, started) {
    let release;
    const waited = new Promise((resolve) => { release = resolve; });
    let holding;
    const locked = new Promise((resolve, reject) => {
        holding = h.knex.transaction(async (trx) => {
            await trx(table).where({id}).forUpdate().first('id');
            resolve();
            await waited;
            await work(trx);
        });
        holding.catch(reject);
    });
    await locked;
    const running = started();
    await somebodyWaits().finally(release);
    await holding;
    return running;
}

// Resolves once a connection is waiting for a lock.
async function somebodyWaits() {
    for (let i = 0; i < 500; i++) {
        const {rows} = await h.knex.raw("select 1 from pg_stat_activity where wait_event_type = 'Lock' and datname = current_database()");
        if (rows.length > 0) return;
        await new Promise((resolve) => { setTimeout(resolve, 10); });
    }
    throw new Error('Nothing waited for the lock');
}

module.exports = {...f, paymentWorld, whileLocked};
