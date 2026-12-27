'use strict';
const test = require('node:test');
const assert = require('node:assert');
const f = require('./fixtures');
const {h, book, patch, day, at, plus} = f;

test.before(async () => { await h.start(); });
test.after(h.stop);

const created = (res) => assert.strictEqual(res.status, 201, res.text);
const refused = (res) => assert.ok(res.status >= 400 && res.status < 500, `${res.status} ${res.text.slice(0, 300)}`);

test('an existing booking inside the new interval blocks it', async () => {
    const w = await f.world();
    created(await book(w, at(day(), '10:15'), {service: w.short}));
    refused(await book(w, at(day(), '10:00')));
    assert.deepStrictEqual(await f.overlaps(), []);
});

test('a booking that overlaps only the new start blocks it', async () => {
    const w = await f.world();
    created(await book(w, at(day(), '10:00')));
    refused(await book(w, at(day(), '10:30')));
    assert.deepStrictEqual(await f.overlaps(), []);
});

test('identical, leading and enclosing overlaps are refused', async () => {
    const w = await f.world();
    created(await book(w, at(day(), '11:00')));
    for (const options of [{}, {service: w.short}]) refused(await book(w, at(day(), '11:00'), options));
    refused(await book(w, at(day(), '10:30')));
    refused(await book(w, at(day(), '11:15'), {service: w.short}));
});

test('back to back bookings are allowed', async () => {
    const w = await f.world();
    created(await book(w, at(day(), '10:00')));
    created(await book(w, at(day(), '11:00')));
    created(await book(w, at(day(), '09:00')));
});

test('an employee can not be booked at two venues at once', async () => {
    const w = await f.world();
    const second = await f.addVenue(w);
    await f.addSchedule(w, w.employee, second, ['09:00', '17:00']);
    created(await book(w, at(day(), '10:00')));
    refused(await book(w, at(day(), '10:00'), {venue: second}));
    assert.deepStrictEqual(await f.available(w, day(), {venue: second}),
        [[at(day(), '09:00'), at(day(), '10:00')], [at(day(), '11:00'), at(day(), '17:00')]]);
});

test('items of one request can not give one employee two things at once', async () => {
    const w = await f.world();
    const start = at(day(), '10:00');
    refused(await book(w, start, {items: [f.itemAttributes(w, start), f.itemAttributes(w, plus(start, 30))]}));
    assert.strictEqual((await h.knex('bookings')).length, 0);
});

test('cancelling frees the time', async () => {
    const w = await f.world();
    const start = at(day(), '10:00');
    const first = await book(w, start);
    created(first);
    assert.strictEqual((await h.api('DELETE', `/bookings/${first.body.data.id}`, {token: w.customer.token})).status, 204);
    created(await book(w, start));
});

test('simultaneous attempts for one slot: exactly one wins', async () => {
    for (let round = 0; round < 3; round++) {
        const w = await f.world();
        const start = at(day(), '10:00');
        const results = await Promise.all(Array.from({length: 12}, () => book(w, start)));
        assert.deepStrictEqual(results.map((r) => r.status).filter((s) => s === 201).length, 1,
            `round ${round}: ${results.map((r) => r.status)}`);
        results.filter((r) => r.status !== 201).forEach(refused);
        assert.strictEqual((await h.knex('bookings')).length, 1);
        assert.strictEqual((await h.knex('booking_items')).length, 1);
    }
});

test('simultaneous partly overlapping attempts never overlap', async () => {
    const w = await f.world();
    const starts = ['10:00', '10:15', '10:30', '10:45', '11:00', '11:15', '11:30', '11:45'];
    const results = await Promise.all(starts.map((time) => book(w, at(day(), time))));
    assert.ok(results.some((r) => r.status === 201));
    assert.deepStrictEqual(await f.overlaps(), []);
});

test('simultaneous reschedules into one slot: exactly one wins', async () => {
    const w = await f.world();
    const ids = [];
    for (const time of ['09:00', '10:00', '11:00', '12:00']) {
        const res = await book(w, at(day(), time));
        created(res);
        ids.push(res.body.data.id);
    }
    const target = at(day(), '15:00');
    const results = await Promise.all(ids.map((id) => patch(w.owner, `/bookings/${id}`,
        {start_at: target, end_at: plus(target, 60)})));
    assert.strictEqual(results.filter((r) => r.status === 200).length, 1, `${results.map((r) => r.status)}`);
    const items = await h.knex('booking_items').where({start_at: target});
    assert.strictEqual(items.length, 1);
    assert.deepStrictEqual(await f.overlaps(), []);
});

test('a new booking racing a reschedule never overlaps', async () => {
    for (let round = 0; round < 4; round++) {
        const w = await f.world();
        const first = await book(w, at(day(), '09:00'));
        const target = at(day(), '14:00');
        await Promise.all([
            patch(w.owner, `/bookings/${first.body.data.id}`, {start_at: target}),
            book(w, target),
        ]);
        assert.deepStrictEqual(await f.overlaps(), []);
        assert.strictEqual((await h.knex('booking_items').where({start_at: target})).length, 1);
    }
});

test('the database itself refuses overlapping items of one employee', async () => {
    const w = await f.world();
    const start = at(day(), '10:00');
    created(await book(w, start));
    const row = await h.knex('booking_items').first();
    delete row.id;
    await assert.rejects(h.knex('booking_items').insert({...row, start_at: plus(start, 30), end_at: plus(start, 90)}),
        /booking_items_no_overlap/);
    await assert.rejects(h.knex('booking_items').insert({...row, start_at: plus(start, 120), end_at: plus(start, 60)}),
        /booking_items_time_order/);
});

test('the database refuses references to rows that do not exist', async () => {
    const w = await f.world();
    created(await book(w, at(day(), '10:00')));
    const {id, ...row} = await h.knex('booking_items').first();
    const later = {...row, start_at: at(day(), '15:00'), end_at: at(day(), '16:00')};
    for (const column of ['booking_id', 'service_id', 'employee_id', 'venue_id', 'business_id']) {
        await assert.rejects(h.knex('booking_items').insert({...later, [column]: 999999}), /foreign key/, column);
    }
});

test('simultaneous item additions never overlap', async () => {
    const w = await f.world();
    const first = await book(w, at(day(), '09:00'));
    const second = await book(w, at(day(), '10:00'));
    const add = (res) => h.api('POST', '/booking-items', {token: w.owner.token, body: {data: {attributes:
        {booking_id: res.body.data.id, ...f.itemAttributes(w, at(day(), '15:00'))}}}});
    const results = await Promise.all([add(first), add(second), add(first), add(second)]);
    assert.strictEqual(results.filter((r) => r.status === 201).length, 1, `${results.map((r) => r.status)}`);
    assert.deepStrictEqual(await f.overlaps(), []);
});

test('a cancellation racing a reschedule leaves booking and items in agreement', async () => {
    for (let round = 0; round < 4; round++) {
        const w = await f.world();
        const res = await book(w, at(day(), '10:00'));
        const url = `/bookings/${res.body.data.id}`;
        await Promise.all([
            patch(w.owner, url, {start_at: at(day(), '14:00')}),
            h.api('DELETE', url, {token: w.owner.token}),
        ]);
        const booking = await h.knex('bookings').first();
        const item = await h.knex('booking_items').first();
        assert.ok(booking.cancelled_at && item.cancelled_at);
        assert.strictEqual(booking.start_at.toISOString(), item.start_at.toISOString());
    }
});

test('the date format the mobile app sends is understood', async () => {
    const zone = 'Asia/Tokyo';
    const w = await f.world({zone});
    const local = (time) => `${day()}T${time}:00.000+0900`;
    const item = {...f.itemAttributes(w, at(day(), '10:00', zone)), start_at: local('10:00'), end_at: local('11:00')};
    created(await book(w, item.start_at, {items: [item]}));
    assert.strictEqual((await h.knex('booking_items').first()).start_at.toISOString(), at(day(), '10:00', zone));
});
