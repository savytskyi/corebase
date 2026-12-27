'use strict';
// Cash payments, totals of bookings and reviews, also when requests arrive at the same time.
const {test, before, after, beforeEach} = require('node:test');
const assert = require('node:assert');
const {h, world, day, at, itemAttributes, book, patch} = require('./fixtures');

let w;
before(h.start);
after(h.stop);
beforeEach(async () => { w = await world(); });

const send = (method, actor, url, attributes) =>
    h.api(method, url, {token: actor.token, body: {data: {attributes}}});
const statuses = (responses) => responses.map((r) => r.status).sort();
const row = (table, id) => h.knex(table).where({id}).first();

async function booked(options) {
    const res = await book(w, at(day(), '10:00'), options);
    assert.strictEqual(res.status, 201, res.text);
    return row('bookings', res.body.data.id);
}

const payCash = (booking) => send('POST', w.manager, '/transactions',
    {business_id: w.business.id, booking_id: booking.id, payment_method_type: 'cash'});

// ---- Cash ----

test('a booking is paid in cash once, however many requests there are', async () => {
    const booking = await booked();
    const responses = await Promise.all(Array.from({length: 6}, () => payCash(booking)));
    assert.deepStrictEqual(statuses(responses), [201, 409, 409, 409, 409, 409]);
    assert.strictEqual((await payCash(booking)).status, 409);
    const payments = await h.knex('transactions').where({booking_id: booking.id});
    assert.deepStrictEqual(payments.map((p) => [p.amount_in_cents, p.active_booking_id]), [[5000, booking.id]]);
});

test('a cancelled booking takes no cash', async () => {
    const booking = await booked();
    assert.strictEqual((await h.api('DELETE', `/bookings/${booking.id}`, {token: w.manager.token})).status, 204);
    const res = await payCash(booking);
    assert.strictEqual(res.status, 409, res.text);
    assert.match(res.text, /cancelled/);
    assert.strictEqual((await h.knex('transactions')).length, 0);
});

test('a cancellation and a cash payment at the same time leave no payment without a claim', async () => {
    const booking = await booked();
    const [paid, cancelled] = await Promise.all([payCash(booking),
        h.api('DELETE', `/bookings/${booking.id}`, {token: w.manager.token})]);
    assert.strictEqual(cancelled.status, 204, cancelled.text);
    assert.ok([201, 409].includes(paid.status), paid.text);
    assert.strictEqual((await h.knex('transactions')).length, paid.status === 201 ? 1 : 0);
});

const cardRow = (booking, extra) => h.insert('transactions', {business_id: w.business.id, user_id: w.customer.id,
    booking_id: booking.id, active_booking_id: booking.id, amount_in_cents: 5000, payment_method_type: 'card',
    stripe_payment_intent_id: 'pi_1', ...extra});

test('a booking paid by card takes no cash', async () => {
    const booking = await booked();
    await cardRow(booking, {stripe_status: 'succeeded', stripe_cleared: true});
    assert.strictEqual((await payCash(booking)).status, 409);
});

test('a card attempt that was given up is cancelled at Stripe before cash is taken', async () => {
    const booking = await booked();
    const attempt = await cardRow(booking, {stripe_status: 'requires_action'});
    h.on('stripe.paymentIntents.retrieve', async () => ({id: 'pi_1', status: 'requires_action'}));
    h.on('stripe.paymentIntents.cancel', async () => ({id: 'pi_1', status: 'canceled'}));
    assert.strictEqual((await payCash(booking)).status, 201);
    assert.strictEqual(h.called('stripe.paymentIntents.cancel').length, 1);
    assert.strictEqual(await row('transactions', attempt.id), undefined);
});

test('cash and card at the same time: one of them is taken', async () => {
    const booking = await booked({attributes: {payment_method_type: 'card'}});
    await h.insert('stripe_customers', {business_id: w.business.id, user_id: w.customer.id, stripe_customer_id: 'cus_a',
        stripe_account_id: 'acct_a'});
    const intent = {id: 'pi_9', status: 'requires_confirmation', amount: 5000, currency: 'usd', customer: 'cus_a',
        metadata: {booking_id: String(booking.id)}};
    let confirmations = 0;
    h.on('stripe.paymentIntents.retrieve', async () => intent);
    h.on('stripe.paymentIntents.confirm', async () => { confirmations++; intent.status = 'succeeded'; return intent; });
    const method = await h.knex('payment_methods').where({user_id: w.customer.id}).first();
    const card = () => h.api('POST', `/payment-methods/${method.id}/stripe-confirm-payment-intent`, {token: w.customer.token, body: {
        business_id: w.business.id, booking_id: booking.id, payment_intent_id: 'pi_9',
        payment_method_id: method.stripe_payment_method_id, local_payment_method_id: method.id}});
    const [cash, byCard] = await Promise.all([payCash(booking), card()]);
    const payments = await h.knex('transactions').where({booking_id: booking.id});
    assert.strictEqual(payments.length, 1, `${cash.status} ${cash.text} / ${byCard.status} ${byCard.text}`);
    assert.strictEqual([cash, byCard].filter((r) => r.status < 300).length, 1, `${cash.text} ${byCard.text}`);
    assert.strictEqual(confirmations, payments[0].payment_method_type === 'card' ? 1 : 0);
});

// ---- Totals ----

const total = async (booking) => (await row('bookings', booking.id)).amount_in_cents;
const addTrim = (booking, time = '11:00') => send('POST', w.manager, '/booking-items',
    {booking_id: booking.id, ...itemAttributes(w, at(day(), time), {service: w.short})});

test('the total follows the items that are added, changed and removed', async () => {
    const booking = await booked();
    assert.strictEqual(await total(booking), 5000);
    const added = await addTrim(booking);
    assert.strictEqual(added.status, 201, added.text);
    assert.strictEqual(await total(booking), 6500);

    // What the service costs by now does not matter: it was booked for 15.00.
    await h.knex('services').where({id: w.short.id}).update({price_in_cents: 9900});
    const other = await patch(w.manager, `/booking-items/${added.body.data.id}`, {service_id: w.service.id});
    assert.strictEqual(other.status, 200, other.text);
    assert.strictEqual(await total(booking), 10000);
    await patch(w.manager, `/booking-items/${added.body.data.id}`, {comments: 'window seat', service_id: w.service.id});
    assert.strictEqual(await total(booking), 10000);

    const [first, last] = await h.knex('booking_items').where({booking_id: booking.id}).orderBy('start_at');
    const remove = (item) => h.api('DELETE', `/booking-items/${item.id}`, {token: w.manager.token});
    assert.equal((await remove(first)).status, 204);
    const conflict = await remove(last);
    assert.equal(conflict.status, 409, conflict.text);
    assert.match(conflict.body.error, /cancel the booking/i);
    const stored = await row('bookings', booking.id);
    assert.deepEqual([stored.amount_in_cents, stored.start_at, stored.end_at], [5000, last.start_at, last.end_at]);
    assert.deepEqual((await h.knex('booking_items').where({booking_id: booking.id})).map(({id}) => id), [last.id]);
});

test('an agreed price is kept when items change', async () => {
    const booking = await booked({actor: w.manager, attributes: {customer_id: w.customer.id, amount_in_cents: 4000}});
    assert.strictEqual(await total(booking), 4000);
    const added = await addTrim(booking);
    assert.strictEqual(await total(booking), 5500);
    await h.api('DELETE', `/booking-items/${added.body.data.id}`, {token: w.manager.token});
    assert.strictEqual(await total(booking), 4000);
});

test('items that are changed at the same time all count', async () => {
    const booking = await booked();
    const added = await Promise.all(['11:00', '11:30', '12:00', '12:30'].map((time) => addTrim(booking, time)));
    assert.deepStrictEqual(statuses(added), [201, 201, 201, 201]);
    assert.strictEqual(await total(booking), 11000);
    const {id} = added[0].body.data;
    await Promise.all([1, 2, 3].map(() => h.api('DELETE', `/booking-items/${id}`, {token: w.manager.token})));
    assert.strictEqual(await total(booking), 9500);
});

test('concurrent deletion of two items leaves one live service, its price and span', async () => {
    const booking = await booked();
    assert.equal((await addTrim(booking)).status, 201);
    const items = await h.knex('booking_items').where({booking_id: booking.id});
    const result = await Promise.all(items.map(({id}) => h.api('DELETE', `/booking-items/${id}`, {token: w.manager.token})));
    assert.deepEqual(statuses(result), [204, 409]);
    const [remaining] = await h.knex('booking_items').where({booking_id: booking.id}).whereNull('cancelled_at');
    const stored = await row('bookings', booking.id);
    assert.deepEqual([stored.cancelled_at, stored.amount_in_cents, stored.start_at, stored.end_at],
        [null, remaining.price_in_cents, remaining.start_at, remaining.end_at]);
});

test('the total of a paid booking does not change; its times still do', async () => {
    const booking = await booked();
    assert.equal((await addTrim(booking)).status, 201);
    assert.equal((await payCash(booking)).status, 201);
    const refused = await addTrim(booking, '12:00');
    assert.equal(refused.status, 409, refused.text);
    assert.match(refused.body.error, /price can not change/);
    const [item] = await h.knex('booking_items').where({booking_id: booking.id}).orderBy('start_at');
    const deletion = await h.api('DELETE', `/booking-items/${item.id}`, {token: w.manager.token});
    assert.equal(deletion.status, 409, deletion.text);
    assert.match(deletion.body.error, /price can not change/);
    assert.equal((await h.knex('booking_items').where({booking_id: booking.id})).length, 2);
    const moved = await patch(w.manager, `/booking-items/${item.id}`, {start_at: at(day(), '13:00')});
    assert.equal(moved.status, 200, moved.text);
    assert.equal(await total(booking), 6500);
});

// ---- Reviews ----

const finish = (booking) => h.knex('bookings').where({id: booking.id})
    .update({start_at: new Date(Date.now() - 7200000), end_at: new Date(Date.now() - 3600000)});
const review = (booking, actor = w.customer, extra = {}) => send('POST', actor, '/reviews', {business_id: w.business.id,
    venue_id: w.venue.id, service_id: w.service.id, employee_id: w.employee.id, booking_id: booking.id, rating: 4, ...extra});

test('only an appointment that is over can be reviewed', async () => {
    const booking = await booked();
    assert.strictEqual((await review(booking)).status, 409);
    await h.knex('bookings').where({id: booking.id}).update({start_at: new Date(Date.now() - 60000)});
    assert.strictEqual((await review(booking)).status, 409, 'it has started, but is not over');
    await finish(booking);
    await h.knex('bookings').where({id: booking.id}).update({cancelled_at: new Date()});
    assert.strictEqual((await review(booking)).status, 409);
    assert.strictEqual((await h.knex('reviews')).length, 0);
    await h.knex('bookings').where({id: booking.id}).update({cancelled_at: null});
    assert.strictEqual((await review(booking)).status, 201);
});

test('a booking has one review, however many requests there are', async () => {
    const booking = await booked();
    await finish(booking);
    const responses = await Promise.all(Array.from({length: 6}, (_, i) => review(booking, i % 2 ? w.manager : w.customer)));
    assert.deepStrictEqual(statuses(responses), [201, 409, 409, 409, 409, 409]);
    assert.match(responses.find((r) => r.status === 409).text, /already has a review/);

    // After it is deleted there may be another, and the booking shows that one. Management deletes
    // it: whichever request came first decides whether the customer is its author.
    const [first] = await h.knex('reviews');
    assert.strictEqual((await h.api('DELETE', `/reviews/${first.id}`, {token: w.manager.token})).status, 204);
    const second = await review(booking);
    assert.strictEqual(second.status, 201, second.text);
    const shown = await h.api('GET', `/bookings/${booking.id}`, {token: w.customer.token});
    assert.strictEqual(shown.body.data.relationships.review.data.id, second.body.data.id);
});

test('ratings are 1 to 5, also for the database', async () => {
    const booking = await booked();
    await finish(booking);
    for (const rating of [0, 6, -1, 2.5, 'many']) {
        assert.strictEqual((await review(booking, w.customer, {rating})).status, 400, String(rating));
    }
    const {body} = await review(booking);
    for (const rating of [0, 6]) {
        assert.strictEqual((await patch(w.customer, `/reviews/${body.data.id}`, {rating})).status, 400);
        await assert.rejects(h.knex('reviews').where({id: body.data.id}).update({rating}), /reviews_rating_range/);
    }
});
