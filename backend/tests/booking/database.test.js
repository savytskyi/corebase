'use strict';
// Partial failures, deletions, relations and query counts.
const test = require('node:test');
const assert = require('node:assert');
const f = require('./fixtures');
const {h, book, patch, day, at, plus} = f;

test.before(async () => { await h.start(); });
test.after(h.stop);

const count = async (table) => (await h.knex(table)).length;

// Makes every insert into a table fail, as a crash or constraint error half way would.
async function failing(table, run) {
    await h.knex.raw(`create or replace function test_boom() returns trigger language plpgsql as
        $$ begin raise exception 'injected failure'; end $$`);
    await h.knex.raw(`create trigger test_boom before insert on ${table} for each row execute function test_boom()`);
    try {
        return await run();
    } finally {
        await h.knex.raw(`drop trigger test_boom on ${table}`);
    }
}

test('a booking whose items fail to save leaves nothing behind', async () => {
    const w = await f.world();
    const start = at(day(), '10:00');
    const items = [f.itemAttributes(w, start), f.itemAttributes(w, plus(start, 60), {comments: 'x'.repeat(300)})];
    const res = await book(w, start, {items});
    assert.ok(res.status >= 400, res.text);
    assert.deepStrictEqual([await count('bookings'), await count('booking_items')], [0, 0]);
});

test('a venue or service whose links fail to save leaves nothing behind', async () => {
    const w = await f.world();
    const venues = await count('venues');
    const services = await count('services');
    await failing('service_venues', async () => {
        const attributes = {business_id: w.business.id, display_name: 'N', address1: 'a', city: 'c', country: 'US', zip: 'z'};
        const venue = await h.api('POST', '/venues', {token: w.owner.token, body: {data: {attributes}}});
        assert.ok(venue.status >= 400, venue.text);
        const service = await h.api('POST', '/services', {token: w.owner.token, body: {data: {attributes:
            {business_id: w.business.id, display_name: 'S', description: 'd', duration_in_minutes: 30, price_in_cents: 1}}}});
        assert.ok(service.status >= 400, service.text);
    });
    assert.deepStrictEqual([await count('venues'), await count('services')], [venues, services]);
});

test('a failing mail provider does not fail a saved booking or change', async () => {
    const w = await f.world();
    h.on('mail.send', () => Promise.reject(new Error('mail down')));
    const res = await book(w, at(day(), '10:00'));
    assert.strictEqual(res.status, 201, res.text);
    assert.strictEqual((await patch(w.owner, `/bookings/${res.body.data.id}`, {comments: 'x'})).status, 200);
});

test('a card payment can not be claimed for a booking cancelled meanwhile', async () => {
    const w = await f.world();
    assert.strictEqual((await book(w, at(day(), '10:00'), {attributes: {payment_method_type: 'card'}})).status, 201);
    const booking = await h.knex('bookings').first();
    const method = await h.knex('payment_methods').first();
    await h.knex('businesses').where({id: w.business.id}).update({stripe_account_id: 'acct_a'});
    // The cancellation lands after the payment was checked, just before the claim.
    h.on('stripe.paymentIntents.retrieve', async () => {
        await h.api('DELETE', `/bookings/${booking.id}`, {token: w.customer.token});
        return {id: 'pi_race', status: 'requires_confirmation', amount: booking.amount_in_cents, currency: 'usd',
            customer: method.stripe_customer_id, metadata: {booking_id: String(booking.id)}};
    });
    const res = await h.api('POST', `/payment-methods/${method.id}/stripe-confirm-payment-intent`, {token: w.customer.token, body: {
        payment_intent_id: 'pi_race', payment_method_id: method.stripe_payment_method_id,
        booking_id: booking.id, local_payment_method_id: method.id, business_id: w.business.id}});
    assert.ok(res.status >= 400, res.text);
    assert.ok((await h.knex('bookings').first()).cancelled_at);
    assert.deepStrictEqual(h.called('stripe.paymentIntents.confirm'), []);
    assert.strictEqual(await count('transactions'), 0);
});

test('confirmation emails show the time at the venue', async () => {
    const zone = 'Asia/Tokyo';
    const w = await f.world({zone});
    assert.strictEqual((await book(w, at(day(), '10:00', zone))).status, 201);
    const [mail] = h.called('mail.send');
    assert.ok(JSON.stringify(mail.args).includes('10:00'), JSON.stringify(mail.args).slice(0, 600));
});

test('retirement blocks on future bookings and keeps completed and cancelled venue history', async () => {
    const w = await f.world();
    const historical = await book(w, at(day(-2), '10:00'), {actor: w.owner, attributes: {customer_id: w.customer.id}});
    const future = await book(w, at(day(), '10:00'));
    assert.equal(historical.status, 201, historical.text);
    assert.equal(future.status, 201, future.text);
    const remove = (url) => h.api('DELETE', url, {token: w.owner.token});
    const venueUrl = `/venues/${w.venue.id}`;
    const conflict = await remove(venueUrl);
    assert.equal(conflict.status, 409, conflict.text);
    assert.match(conflict.body.error, /move or cancel/i);
    assert.equal((await h.api('GET', venueUrl)).status, 200);
    assert.equal((await h.knex('bookings').where({id: future.body.data.id}).first()).cancelled_at, null);

    // Explicit cancellation is required before retirement. Retiring a service still preserves history.
    assert.equal((await remove(`/bookings/${future.body.data.id}`)).status, 204);
    for (const url of [`/services/${w.service.id}`, venueUrl]) {
        const res = await remove(url);
        assert.equal(res.status, 204, `${url} ${res.text}`);
        assert.equal((await h.api('GET', url, {token: w.owner.token})).status, 404, url);
    }
    const list = await h.api('GET', `/bookings?business_id=${w.business.id}`, {token: w.owner.token});
    const types = list.body.included.map((o) => o.type);
    assert.ok(types.includes('service') && types.includes('venue'), types.join());
    assert.equal(list.body.data.find(({id}) => id === historical.body.data.id).attributes.cancelled_at, null);
    assert.equal((await book(w, at(day(), '14:00'))).status, 404);
});

test('saving venue or service staff twice does not duplicate links', async () => {
    const w = await f.world();
    const relationships = {employees: {data: [{type: 'users', id: w.employee.id}]}};
    for (let i = 0; i < 2; i++) {
        for (const url of [`/venues/${w.venue.id}`, `/services/${w.service.id}`]) {
            const res = await h.api('PATCH', url, {token: w.owner.token,
                body: {data: {attributes: {business_id: w.business.id}, relationships}}});
            assert.ok(res.status < 300, res.text);
        }
    }
    assert.strictEqual((await h.knex('user_venues').where({venue_id: w.venue.id, user_id: w.employee.id})).length, 1);
    assert.strictEqual((await h.knex('user_services').where({service_id: w.service.id, employee_id: w.employee.id})).length, 1);
});

test('the booking list uses the same number of queries for 2 and 20 bookings', async () => {
    const w = await f.world({shifts: [['00:00', '23:59']]});
    const queries = async () => {
        let n = 0;
        const counter = () => { n++; };
        h.knex.on('query', counter);
        const res = await h.api('GET', `/bookings?business_id=${w.business.id}`, {token: w.owner.token});
        h.knex.removeListener('query', counter);
        assert.strictEqual(res.status, 200, res.text);
        return {n, bookings: res.body.data.length, items: res.body.included.filter((o) => o.type === 'booking_item').length};
    };
    const add = async (from, to) => {
        for (let i = from; i < to; i++) assert.strictEqual((await book(w, at(day(7 + i), '10:00'))).status, 201);
    };
    await add(0, 2);
    const small = await queries();
    await add(2, 20);
    const large = await queries();
    assert.deepStrictEqual([small.bookings, large.bookings, large.items], [2, 20, 20]);
    assert.strictEqual(large.n, small.n, `${small.n} queries for 2 bookings, ${large.n} for 20`);
});
