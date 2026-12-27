'use strict';
// Opening hours, shifts, breaks, durations, boundaries and time zones.
const test = require('node:test');
const assert = require('node:assert');
const f = require('./fixtures');
const {h, moment, book, patch, day, at, plus} = f;

test.before(async () => { await h.start(); });
test.after(h.stop);

const created = (res) => assert.strictEqual(res.status, 201, res.text);
const refused = (res) => assert.ok(res.status >= 400 && res.status < 500, `${res.status} ${res.text.slice(0, 300)}`);
const range = (from, to, zone) => [at(day(), from, zone), at(day(), to, zone)];

test('a break between shifts can not be booked over', async () => {
    const w = await f.world({shifts: [['09:00', '12:00'], ['13:00', '17:00']]});
    assert.deepStrictEqual(await f.available(w, day()), [range('09:00', '12:00'), range('13:00', '17:00')]);
    refused(await book(w, at(day(), '11:30')));
    refused(await book(w, at(day(), '12:00'), {service: w.short}));
    created(await book(w, at(day(), '11:00')));
    created(await book(w, at(day(), '13:00')));
});

test('adjacent and overlapping shifts are one working period', async () => {
    const w = await f.world({shifts: [['09:00', '12:00'], ['12:00', '15:00'], ['14:00', '17:00']]});
    assert.deepStrictEqual(await f.available(w, day()), [range('09:00', '17:00')]);
    created(await book(w, at(day(), '11:30')));
});

test('several schedule rows for one employee and venue add up', async () => {
    const w = await f.world({shifts: [['09:00', '11:00']]});
    await f.addSchedule(w, w.employee, w.venue, ['14:00', '16:00']);
    assert.deepStrictEqual(await f.available(w, day()), [range('09:00', '11:00'), range('14:00', '16:00')]);
});

test('venue opening hours limit employee hours', async () => {
    const w = await f.world();
    await h.knex('venues').where({id: w.venue.id}).update(f.hours(['10:00', '13:00'], ['14:00', '16:00']));
    assert.deepStrictEqual(await f.available(w, day()), [range('10:00', '13:00'), range('14:00', '16:00')]);
    refused(await book(w, at(day(), '09:00')));
    refused(await book(w, at(day(), '15:30')));
    created(await book(w, at(day(), '10:00')));
});

test('a venue with opening hours is closed on days without them', async () => {
    const w = await f.world();
    const open = f.hours(['09:00', '17:00']);
    const closed = moment.utc(day()).format('dddd').toLowerCase();
    open[`${closed}1_start`] = null;
    open[`${closed}1_end`] = null;
    await h.knex('venues').where({id: w.venue.id}).update(open);
    assert.deepStrictEqual(await f.available(w, day()), []);
    refused(await book(w, at(day(), '10:00')));
});

test('a venue that never set opening hours follows employee hours', async () => {
    const w = await f.world();
    assert.deepStrictEqual(await f.available(w, day()), [range('09:00', '17:00')]);
});

test('an end time of midnight means the end of the day', async () => {
    const w = await f.world({shifts: [['22:00', '00:00']]});
    assert.deepStrictEqual(await f.available(w, day()), [[at(day(), '22:00'), at(day(8), '00:00')]]);
    created(await book(w, at(day(), '23:00')));
});

test('bookings must lie inside working hours', async () => {
    const w = await f.world();
    refused(await book(w, at(day(), '08:30')));
    refused(await book(w, at(day(), '16:30')));
    created(await book(w, at(day(), '09:00')));
    created(await book(w, at(day(), '16:00')));
});

test('a booking that starts before the shift still blocks its overlap', async () => {
    const w = await f.world();
    const res = await book(w, at(day(), '09:00'));
    created(res);
    await h.knex('booking_items').update({start_at: at(day(), '08:30'), end_at: at(day(), '09:30')});
    assert.deepStrictEqual(await f.available(w, day()), [range('09:30', '17:00')]);
});

test('the server decides how long a customer booking lasts', async () => {
    const w = await f.world();
    const res = await book(w, at(day(), '10:00'), {minutes: 5});
    created(res);
    const item = await h.knex('booking_items').first();
    const booking = await h.knex('bookings').first();
    assert.deepStrictEqual([item.duration_in_minutes, item.end_at.toISOString(), booking.end_at.toISOString()],
        [60, at(day(), '11:00'), at(day(), '11:00')]);
});

test('booking times come from the items, not from the booking attributes', async () => {
    const w = await f.world();
    created(await book(w, at(day(), '10:00'), {attributes: {start_at: at(day(), '03:00'), end_at: at(day(), '04:00')}}));
    const booking = await h.knex('bookings').first();
    assert.deepStrictEqual([booking.start_at.toISOString(), booking.end_at.toISOString()], range('10:00', '11:00'));
});

test('staff may set a custom duration, and it must be consistent', async () => {
    const w = await f.world();
    created(await book(w, at(day(), '10:00'), {actor: w.owner, minutes: 90}));
    assert.strictEqual((await h.knex('booking_items').first()).duration_in_minutes, 90);
    const start = at(day(), '14:00');
    refused(await book(w, start, {actor: w.owner, items: [{...f.itemAttributes(w, start), end_at: start}]}));
});

test('customers can not book in the past, staff can record it', async () => {
    const w = await f.world();
    const past = at(day(-7), '10:00');
    refused(await book(w, past));
    created(await book(w, past, {actor: w.owner}));
});

test('only employees who offer the service at the venue can be booked', async () => {
    const w = await f.world();
    const start = at(day(), '10:00');
    await h.knex('service_venues').where({venue_id: w.venue.id, service_id: w.service.id}).update({enabled: false});
    refused(await book(w, start));
    await h.knex('service_venues').update({enabled: true});
    await h.knex('user_services').where({employee_id: w.employee.id}).update({enabled: false});
    refused(await book(w, start));
    await h.knex('user_services').update({enabled: true});
    created(await book(w, start));
});

test('a former employee has no availability', async () => {
    const w = await f.world();
    await h.knex('user_businesses').where({user_id: w.employee.id, business_id: w.business.id})
        .update({is_employee: false, is_customer: true});
    assert.deepStrictEqual(await f.available(w, day()), []);
    refused(await book(w, at(day(), '10:00')));
});

test('working hours are read in the venue time zone', async () => {
    const zone = 'America/New_York';
    const w = await f.world({zone});
    assert.deepStrictEqual(await f.available(w, day()), [range('09:00', '17:00', zone)]);
    created(await book(w, at(day(), '09:00', zone)));
    refused(await book(w, at(day(), '08:00', zone)));
});

// The next spring-forward and fall-back days of a zone.
function transitions(zone) {
    const z = moment.tz.zone(zone);
    const found = {};
    for (let i = 0; i < z.untils.length - 1 && !(found.spring && found.fall); i++) {
        if (z.untils[i] <= Date.now()) continue;
        const kind = z.offsets[i + 1] < z.offsets[i] ? 'spring' : 'fall';
        found[kind] = found[kind] || moment.tz(z.untils[i], zone).format('YYYY-MM-DD');
    }
    return found;
}

for (const zone of ['America/New_York', 'Europe/Kyiv', 'Australia/Sydney']) {
    test(`daylight saving transitions in ${zone}`, async () => {
        const w = await f.world({zone});
        const {spring, fall} = transitions(zone);
        for (const date of [spring, fall]) {
            const before = moment.utc(date).subtract(1, 'day').format('YYYY-MM-DD');
            for (const d of [before, date]) {
                assert.deepStrictEqual(await f.available(w, d), [[at(d, '09:00', zone), at(d, '17:00', zone)]], d);
            }
            created(await book(w, at(date, '09:00', zone), {actor: w.owner}));
            refused(await book(w, at(date, '08:00', zone), {actor: w.owner}));
        }
    });

    test(`a shift across the clock change in ${zone} has its real length`, async () => {
        const w = await f.world({zone, shifts: [['00:00', '06:00']]});
        const {spring, fall} = transitions(zone);
        const hoursOf = async (date) => (await f.available(w, date))
            .reduce((sum, [from, to]) => sum + (new Date(to) - new Date(from)) / 3600000, 0);
        assert.strictEqual(await hoursOf(spring), 5);
        assert.strictEqual(await hoursOf(fall), 7);
    });
}

test('a date range covers each calendar day once across a clock change', async () => {
    const zone = 'America/New_York';
    const w = await f.world({zone});
    const {fall} = transitions(zone);
    const from = moment.utc(fall).subtract(2, 'days').format('YYYY-MM-DD');
    const to = moment.utc(fall).add(2, 'days').format('YYYY-MM-DD');
    const res = await h.api('GET', `/bookings/get/available?business_id=${w.business.id}&venue_id=${w.venue.id}&start_date=${from}&end_date=${to}`);
    assert.strictEqual(res.status, 200, res.text);
    assert.deepStrictEqual(res.body.data.map((d) => d.date), [0, 1, 2, 3, 4].map((n) => moment.utc(from).add(n, 'days').format('YYYY-MM-DD')));
});

test('availability without a venue id uses the only venue and its time zone', async () => {
    const zone = 'Asia/Tokyo';
    const w = await f.world({zone});
    const res = await h.api('GET', `/bookings/get/available?business_id=${w.business.id}&start_date=${day()}&end_date=${day()}`,
        {token: w.owner.token});
    assert.strictEqual(res.status, 200, res.text);
    assert.strictEqual(res.body.data[0].venues[w.venue.id].employee[w.employee.id].availableTimes[0].startAt, at(day(), '09:00', zone));
});

test('availability ranges are bounded and validated', async () => {
    const w = await f.world();
    const get = (query) => h.api('GET', `/bookings/get/available?business_id=${w.business.id}&venue_id=${w.venue.id}${query}`);
    assert.strictEqual((await get('')).status, 200);
    assert.strictEqual((await get(`&start_date=${day()}&end_date=${day(5000)}`)).status, 400);
    assert.strictEqual((await get('&start_date=soon')).status, 400);
    assert.strictEqual((await get(`&start_date=${day(9)}&end_date=${day(8)}`)).status, 400);
});

test('availability of a venue of another business is not served', async () => {
    const w = await f.world();
    const res = await h.api('GET', `/bookings/get/available?business_id=${w.business.id}&venue_id=${w.other.venue.id}`);
    assert.ok(res.status >= 400 && res.status < 500, `${res.status}`);
});

test('rescheduling moves the items, and the old time becomes free', async () => {
    const w = await f.world();
    const start = at(day(), '10:00');
    const items = [f.itemAttributes(w, start), f.itemAttributes(w, plus(start, 60), {service: w.short})];
    const res = await book(w, start, {items});
    created(res);
    const target = at(day(8), '13:00');
    const moved = await patch(w.employee, `/bookings/${res.body.data.id}`, {start_at: target, end_at: plus(target, 90)});
    assert.strictEqual(moved.status, 200, moved.text);
    const rows = await h.knex('booking_items').orderBy('start_at');
    assert.deepStrictEqual(rows.map((r) => r.start_at.toISOString()), [target, plus(target, 60)]);
    assert.deepStrictEqual(await f.available(w, day()), [range('09:00', '17:00')]);
    created(await book(w, start));
});

test('rescheduling obeys the same rules as booking', async () => {
    const w = await f.world();
    const first = await book(w, at(day(), '10:00'));
    created(await book(w, at(day(), '12:00')));
    const url = `/bookings/${first.body.data.id}`;
    for (const time of ['12:30', '08:00', '16:30']) {
        refused(await patch(w.owner, url, {start_at: at(day(), time)}));
    }
    const booking = await h.knex('bookings').where({id: first.body.data.id}).first();
    assert.strictEqual(booking.start_at.toISOString(), at(day(), '10:00'));
    // Overlapping its own old time is fine.
    assert.strictEqual((await patch(w.owner, url, {start_at: at(day(), '10:30')})).status, 200);
});

test('moving a booking to another venue moves its items and checks its hours', async () => {
    const w = await f.world();
    const second = await f.addVenue(w);
    const res = await book(w, at(day(), '10:00'));
    const url = `/bookings/${res.body.data.id}`;
    refused(await patch(w.owner, url, {venue_id: second.id}));
    await f.addSchedule(w, w.employee, second, ['09:00', '17:00']);
    assert.strictEqual((await patch(w.owner, url, {venue_id: second.id})).status, 200);
    assert.strictEqual((await h.knex('booking_items').first()).venue_id, second.id);
});

test('editing a note does not revalidate an old booking', async () => {
    const w = await f.world();
    const res = await book(w, at(day(), '10:00'));
    await h.knex('employee_schedules').del();
    const booking = await h.knex('bookings').first();
    const saved = await patch(w.owner, `/bookings/${res.body.data.id}`, {comments: 'late', venue_id: booking.venue_id,
        start_at: booking.start_at.toISOString(), end_at: booking.end_at.toISOString()});
    assert.strictEqual(saved.status, 200, saved.text);
});

test('a cancelled booking can not be moved or extended', async () => {
    const w = await f.world();
    const res = await book(w, at(day(), '10:00'));
    const id = res.body.data.id;
    await h.api('DELETE', `/bookings/${id}`, {token: w.owner.token});
    refused(await patch(w.owner, `/bookings/${id}`, {start_at: at(day(), '12:00')}));
    refused(await h.api('POST', '/booking-items', {token: w.owner.token, body: {data: {attributes:
        {booking_id: id, ...f.itemAttributes(w, at(day(), '14:00'))}}}}));
});

test('items added or edited later are checked too, and the booking follows them', async () => {
    const w = await f.world();
    const first = await book(w, at(day(), '10:00'));
    created(await book(w, at(day(), '12:00')));
    const add = (time) => h.api('POST', '/booking-items', {token: w.owner.token, body: {data: {attributes:
        {booking_id: first.body.data.id, ...f.itemAttributes(w, at(day(), time), {service: w.short})}}}});
    refused(await add('12:15'));
    const added = await add('11:00');
    assert.strictEqual(added.status, 201, added.text);
    let booking = await h.knex('bookings').where({id: first.body.data.id}).first();
    assert.strictEqual(booking.end_at.toISOString(), at(day(), '11:30'));

    const url = `/booking-items/${added.body.data.id}`;
    refused(await patch(w.owner, url, {start_at: at(day(), '12:00'), end_at: at(day(), '12:30')}));
    refused(await patch(w.owner, url, {start_at: at(day(), '10:30'), end_at: at(day(), '11:00')}));
    assert.strictEqual((await patch(w.owner, url, {start_at: at(day(), '14:00'), end_at: at(day(), '14:30')})).status, 200);
    booking = await h.knex('bookings').where({id: first.body.data.id}).first();
    assert.strictEqual(booking.end_at.toISOString(), at(day(), '14:30'));
    assert.deepStrictEqual(await f.overlaps(), []);
});
