'use strict';

const {test, before, after} = require('node:test');
const assert = require('node:assert/strict');
const {setTimeout: delay} = require('node:timers/promises');
const {h, world, addVenue, addSchedule, at, day, book, patch, available, hours, itemAttributes, overlaps} = require('./fixtures');

before(h.start);
after(h.stop);

const send = (method, actor, url, attributes, extra) =>
    h.api(method, url, {token: actor.token, body: {data: {attributes, ...extra}}});
const removeVenue = (w) => h.api('DELETE', `/venues/${w.venue.id}`, {token: w.owner.token});
const bookingRow = (id) => h.knex('bookings').where({id}).first();
const venueLinks = (w, data) => send('PATCH', w.owner, `/venues/${w.venue.id}`, {},
    {relationships: {employees: {data}}});
const profileLinks = (w, data, actor = w.owner) => send('PATCH', actor, `/users/${w.employee.id}`,
    {temp_business_id: w.business.id}, {relationships: {venues: {data}}});

async function waitForLock(trx, query, event) {
    for (let attempt = 0; attempt < 160; attempt++) {
        await trx.raw('select pg_stat_clear_snapshot()');
        const found = await trx('pg_stat_activity').where({
            datname: process.env.DATABASE_NAME, wait_event_type: 'Lock',
        }).whereLike('query', query).modify((q) => event && q.where('wait_event', event)).first('pid');
        if (found) return;
        await delay(25);
    }
    assert.fail(`No blocked query matched ${query}`);
}

async function withQueuedBooking(w, write, change) {
    let pending;
    await h.knex.transaction(async (trx) => {
        await trx.raw('select pg_advisory_xact_lock(?, ?)', [0x626f6f6b, w.employee.id]);
        pending = write();
        await waitForLock(trx, '%pg_advisory_xact_lock%', 'advisory');
        await change();
    });
    return pending;
}

const operations = {
    create: (w, start) => book(w, start),
    reschedule: (w, start, bookingId) => patch(w.owner, `/bookings/${bookingId}`, {start_at: start}),
    replace: (w, start, bookingId, id) => send('PUT', w.owner, `/bookings/${bookingId}`, {}, {
        booking_items: [{data: {id, attributes: itemAttributes(w, start)}}],
    }),
    'add item': (w, start, bookingId) => send('POST', w.owner, '/booking-items',
        {booking_id: bookingId, ...itemAttributes(w, start)}),
    'move item': (w, start, bookingId, id) => patch(w.owner, `/booking-items/${id}`, {start_at: start}),
};

async function pastAppointment(w) {
    const saved = await book(w, at(day(-2), '10:00'), {actor: w.owner, attributes: {customer_id: w.customer.id}});
    assert.equal(saved.status, 201, saved.text);
    return [saved.body.data.id, saved.body.included[0].id];
}

for (const [name, write] of Object.entries(operations)) {
    test(`CB-03/06 ${name} enforces the same current eligibility, hours and venue status as availability`, async () => {
        const w = await world();
        const appointment = name === 'create' ? [] : await pastAppointment(w);
        const change = () => write(w, at(day(), '10:00'), ...appointment);
        const venuePath = `/venues/${w.venue.id}`;

        // Venue edits can finish while the appointment waits for its employee.
        const unassigned = await withQueuedBooking(w, change, async () => assert.equal((await venueLinks(w, [])).status, 200));
        assert.deepEqual(await available(w, day()), []);
        assert.equal(unassigned.status, 409, unassigned.text);

        const restored = await profileLinks(w, [{type: 'venues', id: w.venue.id}], w.employee);
        assert.equal(restored.status, 200, restored.text);
        assert.equal((await available(w, day()))[0][0], at(day(), '09:00'));

        const closedAtTen = await withQueuedBooking(w, change, async () => {
            const updated = await patch(w.owner, venuePath, hours(['12:00', '17:00']));
            assert.equal(updated.status, 200, updated.text);
        });
        assert.equal((await available(w, day()))[0][0], at(day(), '12:00'));
        assert.equal(closedAtTen.status, 409, closedAtTen.text);

        const retired = await withQueuedBooking(w, change, async () => assert.equal((await removeVenue(w)).status, 204));
        assert.equal(retired.status, 404, retired.text);
        assert.equal((await h.api('GET', venuePath)).status, 404);
        const rows = await h.knex('booking_items').where({business_id: w.business.id});
        assert.deepEqual(rows.map(({start_at}) => start_at.toISOString()), appointment.length ? [at(day(-2), '10:00')] : []);
    });
}

for (const [writer, name] of [[venueLinks, 'hours'], [removeVenue, 'retirement'], [profileLinks, 'profile assignment']]) {
    for (const operation of ['create', 'move item']) {
        test(`${operation} commits before a waiting ${name} change`, async () => {
            const w = await world();
            const appointment = operation === 'create' ? [] : await pastAppointment(w);
            const checkUnrelated = operation === 'create' && writer === removeVenue;
            if (checkUnrelated) {
                const other = w.other;
                const business_id = other.business.id;
                await h.insert('user_venues', {business_id, user_id: other.employee.id, venue_id: other.venue.id});
                await h.insert('user_services', {business_id, employee_id: other.employee.id, service_id: other.service.id});
                await h.insert('service_venues', {business_id, service_id: other.service.id, venue_id: other.venue.id});
                await addSchedule(other, other.employee, other.venue, ['09:00', '17:00']);
            }
            let booking;
            let change;
            await h.knex.transaction(async (trx) => {
                await trx('users').where({id: w.customer.id}).forUpdate().first();
                booking = operations[operation](w, at(day(), '10:00'), ...appointment);
                // The booking has validated the venue and now waits to check its customer.
                await waitForLock(trx, '%from "users"%for key share%');
                change = writer === venueLinks
                    ? patch(w.owner, `/venues/${w.venue.id}`, hours(['12:00', '17:00']))
                    : writer(w, []);
                await waitForLock(trx, writer === profileLinks ? '%pg_advisory_xact_lock%' : '%from "venues"%for no key update%');
                if (checkUnrelated) {
                    const unrelated = await book(w.other, at(day(), '10:00'));
                    assert.equal(unrelated.status, 201, unrelated.text);
                }
            });
            assert.equal((await booking).status, operation === 'create' ? 201 : 200);
            const result = await change;
            assert.equal(result.status, writer === removeVenue ? 409 : 200, result.text);
            const times = await available(w, day());
            if (writer === profileLinks) {
                assert.deepEqual(times, []);
                assert.equal((await book(w, at(day(), '13:00'))).status, 409);
                assert.equal((await venueLinks(w, [{type: 'users', id: w.employee.id}])).status, 200);
                assert.equal((await book(w, at(day(), '13:00'))).status, 201);
            } else {
                assert.equal(times[0][0], at(day(), writer === venueLinks ? '12:00' : '09:00'));
            }
            const stored = await h.knex('bookings').where({business_id: w.business.id}).orderBy('id').first();
            assert.deepEqual([stored.start_at.toISOString(), stored.cancelled_at], [at(day(), '10:00'), null]);
        });
    }
}

test('moving an appointment to an eligible venue makes the original venue safe to retire', async () => {
    const w = await world();
    const destination = await addVenue(w);
    await addSchedule(w, w.employee, destination, ['09:00', '17:00']);
    const saved = await book(w, at(day(), '10:00'));
    assert.equal(saved.status, 201, saved.text);
    assert.equal((await removeVenue(w)).status, 409);
    const id = saved.body.data.id;
    const moved = await patch(w.owner, `/bookings/${id}`, {venue_id: destination.id});
    assert.equal(moved.status, 200, moved.text);
    assert.equal((await removeVenue(w)).status, 204);
    assert.equal((await bookingRow(id)).venue_id, destination.id);
    const item = await h.knex('booking_items').where({booking_id: id}).first();
    assert.equal(item.venue_id, destination.id);
});

test('configuration changed under contention includes employee schedules and the venue time zone', async () => {
    const w = await world();
    const start = at(day(), '09:00');
    const changed = await withQueuedBooking(w, () => book(w, start), async () => {
        assert.equal((await patch(w.owner, `/venues/${w.venue.id}`, {timezone_name: 'America/New_York'})).status, 200);
    });
    assert.equal(changed.status, 409, changed.text);
    const shift = await h.knex('employee_schedules').where({employee_id: w.employee.id}).first();
    assert.equal((await patch(w.owner, `/employee-schedules/${shift.id}`, hours(['12:00', '17:00']))).status, 200);
    const newStart = at(day(), '12:00', 'America/New_York');
    assert.equal((await available(w, day()))[0][0], newStart);
    assert.equal((await book(w, newStart)).status, 201);
});

test('CB-05 venue hours validate whole pairs on creation and merged updates', async () => {
    const w = await world();
    const path = `/venues/${w.venue.id}`;
    const create = (details) => send('POST', w.owner, '/venues', {business_id: w.business.id,
        display_name: 'New venue', country: 'US', city: 'Test', address1: 'Test', zip: '1', ...details});
    assert.equal((await create({monday1_start: '10:00'})).status, 400);
    assert.equal((await create({monday1_start: '16:00', monday1_end: '09:00'})).status, 400);
    assert.equal((await create({monday1_start: '16:00', monday1_end: '00:00'})).status, 201);

    const row = () => h.knex('venues').where({id: w.venue.id}).first();
    const before = await row();
    assert.equal((await patch(w.owner, path, {monday1_start: '10:00'})).status, 400);
    assert.deepEqual(await row(), before);
    assert.equal((await patch(w.owner, path, {monday1_start: '10:00', monday1_end: '17:00'})).status, 200);
    assert.equal((await patch(w.owner, path, {monday1_start: '11:00'})).status, 200);
    const partial = await row();
    for (const monday1_end of [null, '09:00']) {
        assert.equal((await patch(w.owner, path, {monday1_end})).status, 400);
        assert.deepEqual(await row(), partial);
    }
    assert.equal((await patch(w.owner, path, {monday1_start: null, monday1_end: null})).status, 200);
    assert.equal((await available(w, day()))[0][0], at(day(), '09:00'));
});

test('CB-04 cash quotes reject increases and decreases before reserving time and accept revised or omitted totals', async () => {
    const w = await world();
    const servicePath = `/services/${w.service.id}`;
    const amounts = [6500, 4100, 0];
    for (const [index, price] of amounts.entries()) {
        assert.equal((await patch(w.owner, servicePath, {price_in_cents: price})).status, 200);
        const start = at(day(index + 7), '10:00');
        const rejected = await book(w, start, {attributes: {amount_in_cents: 5000}});
        assert.equal(rejected.status, 409, rejected.text);
        assert.equal(rejected.body.code, 'booking_price_changed');
        assert.deepEqual(rejected.body.quote, {amount_in_cents: price, currency_code: 'usd'});
        assert.deepEqual(await h.knex('bookings').where({start_at: start}), []);
        assert.deepEqual(await h.knex('booking_items').where({start_at: start}), []);
        const accepted = await book(w, start, {attributes: {amount_in_cents: price}});
        assert.equal(accepted.status, 201, accepted.text);
        assert.equal(accepted.body.data.attributes.amount_in_cents, price);
        assert.equal((await h.api('DELETE', `/bookings/${accepted.body.data.id}`, {token: w.customer.token})).status, 204);
    }
    assert.equal((await book(w, at(day(), '11:00'))).body.data.attributes.amount_in_cents, 0);
    const override = await book(w, at(day(), '12:00'), {actor: w.manager, attributes: {amount_in_cents: 3200}});
    assert.equal(override.status, 201, override.text);
    assert.equal(override.body.data.attributes.amount_in_cents, 3200);
    assert.equal(override.body.included[0].attributes.price_in_cents, 0);
});

test('CB-04 a queued cash booking uses the committed price and duration', async () => {
    const w = await world();
    const start = at(day(), '10:00');
    const quote = (amount_in_cents) => book(w, start, {attributes: {amount_in_cents}});
    const rejected = await withQueuedBooking(w, () => quote(5000), async () => {
        const result = await patch(w.owner, `/services/${w.service.id}`, {price_in_cents: 6500, duration_in_minutes: 75});
        assert.equal(result.status, 200, result.text);
    });
    assert.equal(rejected.status, 409, rejected.text);
    assert.deepEqual(rejected.body.quote, {amount_in_cents: 6500, currency_code: 'usd'});
    assert.deepEqual(await h.knex('bookings'), []);
    const accepted = await quote(6500);
    assert.equal(accepted.status, 201, accepted.text);
    assert.equal(accepted.body.included[0].attributes.duration_in_minutes, 75);
    assert.equal(accepted.body.data.attributes.end_at, at(day(), '11:15'));
});

test('a catalogue price edit waits for a cash booking that already validated that price', async () => {
    const w = await world();
    let pending;
    let change;
    await h.knex.transaction(async (trx) => {
        await trx('users').where({id: w.customer.id}).forUpdate().first();
        pending = book(w, at(day(), '10:00'), {attributes: {amount_in_cents: 5000}});
        await waitForLock(trx, '%from "users"%for key share%');
        change = patch(w.owner, `/services/${w.service.id}`, {price_in_cents: 6500});
        await waitForLock(trx, '%update "services"%');
    });
    const booked = await pending;
    assert.equal(booked.status, 201, booked.text);
    assert.equal(booked.body.data.attributes.amount_in_cents, 5000);
    assert.equal((await change).status, 200);
    const stale = await book(w, at(day(), '13:00'), {attributes: {amount_in_cents: 5000}});
    assert.equal(stale.status, 409, stale.text);
    assert.equal(stale.body.quote.amount_in_cents, 6500);
});

test('removing a former employee keeps their appointment and allows explicit reassignment', async () => {
    const w = await world();
    await addSchedule(w, w.manager, w.venue, ['09:00', '17:00']);
    const start = at(day(), '10:00');
    const saved = await book(w, start);
    assert.equal(saved.status, 201, saved.text);
    const removal = await h.api('DELETE', `/users/${w.employee.id}`, {
        token: w.owner.token, headers: {business_id: String(w.business.id)},
    });
    assert.equal(removal.status, 204, removal.text);
    assert.deepEqual(await available(w, day()), []);
    assert.equal((await book(w, at(day(), '12:00'))).status, 403);
    const item = saved.body.included[0];
    assert.equal((await patch(w.owner, `/booking-items/${item.id}`, {comments: 'Arrange cover'})).status, 200);
    assert.equal((await patch(w.owner, `/booking-items/${item.id}`, {start_at: at(day(), '11:00')})).status, 409);
    const moved = await patch(w.owner, `/booking-items/${item.id}`, {employee_id: w.manager.id});
    assert.equal(moved.status, 200, moved.text);
    assert.equal(moved.body.data.attributes.employee_id, w.manager.id);
    assert.equal((await bookingRow(saved.body.data.id)).cancelled_at, null);
});

test('CB-07 a cash receipt preserves its payer and prevents later reassignment', async () => {
    const w = await world();
    const saved = await book(w, at(day(), '10:00'));
    assert.equal(saved.status, 201, saved.text);
    const id = saved.body.data.id;
    const endpoint = `/bookings/${id}`;
    assert.equal((await patch(w.owner, endpoint, {customer_id: w.manager.id})).status, 200);
    const payment = await send('POST', w.owner, '/transactions', {booking_id: id, business_id: w.business.id,
        payment_method_type: 'cash', user_id: w.customer.id});
    assert.equal(payment.status, 201, payment.text);
    const refused = await patch(w.owner, endpoint, {customer_id: w.employee.id});
    const receipt = await h.knex('transactions').where({booking_id: id}).first();
    assert.deepEqual([refused.status, (await bookingRow(id)).customer_id, receipt.user_id], [409, w.manager.id, w.customer.id]);
    const read = await h.api('GET', endpoint, {token: w.owner.token});
    assert.equal(read.body.data.attributes.payment_state, 'cash');
    assert.equal(read.body.included.find(({type}) => type === 'transaction').attributes.user_id, w.customer.id);
});

test('an explicit day 120 is bookable beyond the default availability range', async () => {
    const w = await world();
    const res = await h.api('GET', `/bookings/get/available?business_id=${w.business.id}&venue_id=${w.venue.id}`);
    assert.equal(res.status, 200, res.text);
    assert.equal(res.body.data.length, 102);
    assert.equal(res.body.data.at(-1).date, day(101));
    assert.equal((await available(w, day(120))).length, 1);
    assert.equal((await book(w, at(day(120), '10:00'))).status, 201);
});

test('simultaneous cross-venue requests for the same employee produce one active booking', async () => {
    const w = await world();
    const other = await addVenue(w);
    await addSchedule(w, w.employee, other, ['09:00', '17:00']);
    const results = await Promise.all(Array.from({length: 8}, (_, i) =>
        book(w, at(day(), '10:00'), {venue: i % 2 ? other : w.venue})));
    assert.deepEqual(results.map((r) => r.status).sort(), [201, 409, 409, 409, 409, 409, 409, 409]);
    assert.deepEqual(await overlaps(), []);
});
