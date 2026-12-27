'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const f = require('./payment_world');
const {h, book, patch, at, day, available} = f;

test.before(async () => { await h.start(); });
test.after(h.stop);

test('a checkout grace deadline is enforced before the recovery job runs', async () => {
    const w = await f.paymentWorld();
    const booking = await w.book();
    await w.late(booking.id);

    const res = await w.post(
        `/payment-methods/${w.paymentMethod.id}/stripe-create-payment-intent`,
        {payment_method_id: 'pm_a', business_id: w.business.id, booking_id: booking.id, amount_in_cents: 5000},
    );
    const providerCreates = h.called('stripe.paymentIntents.create').length;
    assert.equal(res.status, 409);
    assert.equal(providerCreates, 0);
});

test('an intent cannot be confirmed after its booking deadline', async () => {
    const w = await f.paymentWorld();
    const booking = await w.book();
    const intent = await w.intentFor(booking.id);
    // The deadline moves between the initial read and the locked claim.
    const response = await f.whileLocked('bookings', booking.id,
        (trx) => trx('bookings').where({id: booking.id}).update({payment_due_at: new Date(Date.now() - 1000)}),
        () => w.confirm(booking.id, intent));
    assert.equal(response.status, 409, response.text);
    assert.equal((await w.confirm(booking.id, intent)).status, 409);
    assert.equal(h.called('stripe.paymentIntents.confirm').length, 0);
    assert.deepEqual(await h.knex('transactions').where({booking_id: booking.id}), []);
});

test('confirmation that took money before the cutoff can reconcile after it', async () => {
    const w = await f.paymentWorld();
    const booking = await w.book();
    const intent = await w.intentFor(booking.id);
    const held = w.stripe.hold('paymentIntents.confirm');
    const confirming = w.confirm(booking.id, intent);
    await held.reached;
    try {
        await w.late(booking.id);
    } finally {
        held.release();
    }
    assert.equal((await confirming).status, 200);
    assert.equal((await w.confirm(booking.id, intent)).status, 200);
    assert.equal(h.called('stripe.paymentIntents.confirm').length, 1);
    await w.deliver();
    assert.equal(await w.state(booking.id), 'paid');
    assert.equal((await w.cancel(booking.id)).status, 204);
    assert.equal(w.stripe.refunds.size, 1);
});

test('a single mistyped shift endpoint is rejected with a field error', async () => {
    const w = await f.world();
    const date = day();
    const weekday = f.DAYS[f.moment.utc(date).isoWeekday() - 1];
    const schedule = await h.knex('employee_schedules').where({employee_id: w.employee.id}).first();
    assert.equal((await available(w, date)).length, 1);
    const endpoint = `/employee-schedules/${schedule.id}`;
    const start = `${weekday}1_start`;
    const end = `${weekday}1_end`;
    for (const changes of [{[start]: '16:00', [end]: '09:00'}, {[end]: '08:00'}, {[end]: null}]) {
        const res = await patch(w.owner, endpoint, changes);
        assert.equal(res.status, 400, res.text);
        assert.match(res.text, new RegExp(`${weekday}1`));
        assert.deepEqual(await h.knex('employee_schedules').where({id: schedule.id}).first(), schedule);
    }
    assert.equal((await available(w, date)).length, 1);
    const midnight = await patch(w.owner, endpoint, {[end]: '00:00'});
    assert.equal(midnight.status, 200, midnight.text);
    assert.equal(midnight.body.data.attributes[end], '00:00:00');
});

test('unsupported wallet creates and changes do not reserve availability', async () => {
    const w = await f.paymentWorld();
    const date = day();
    const before = await available(w, date);
    assert.ok(before.length > 0);
    for (const method of ['apple_pay', 'google_pay']) {
        const res = await book(w, at(date, '10:00'), {attributes: {payment_method_type: method}});
        assert.equal(res.status, 400, res.text);
    }
    assert.deepEqual(await h.knex('bookings').where({business_id: w.business.id}), []);
    assert.deepEqual(await h.knex('booking_items').where({business_id: w.business.id}), []);
    assert.deepEqual(await available(w, date), before);

    const historical = await w.book();
    assert.equal((await w.change(historical.id, {payment_method_type: 'apple_pay'})).status, 400);
    await h.knex('bookings').where({id: historical.id}).update({payment_method_type: 'apple_pay'});
    const edited = await w.change(historical.id, {payment_method_type: 'apple_pay', comments: 'Historical record'});
    assert.equal(edited.status, 200, edited.text);
    assert.equal((await w.row(historical.id)).payment_method_type, 'apple_pay');
    assert.equal((await w.change(historical.id, {payment_method_type: 'google_pay'})).status, 400);
});

test('recorded cash is classified as cash in the booking list', async () => {
    const w = await f.paymentWorld();
    const booking = await w.book();
    const onArrival = await w.book('12:00', {type: 'cash'});
    const unpaid = await w.book('14:00');
    const cash = await h.api('POST', '/transactions', {token: w.owner.token,
        body: {data: {attributes: {business_id: w.business.id, booking_id: booking.id, payment_method_type: 'cash'}}}});
    assert.equal(cash.status, 201, cash.text);
    assert.equal(await w.state(booking.id), 'cash');
    const list = (payment) => h.api('GET', `/bookings?business_id=${w.business.id}&payment=${payment}`,
        {token: w.owner.token});
    const cashRows = (await list('cash')).body.data.map(({id}) => Number(id));
    const waitingRows = (await list('waiting')).body.data.map(({id}) => Number(id));
    assert.deepEqual(cashRows.sort((a, b) => a - b), [booking.id, onArrival.id]);
    assert.deepEqual(waitingRows, [unpaid.id]);
});

test('filtering by both customer and service intersects the filters', async () => {
    const w = await f.world();
    const next = await h.createUser('qa_second_customer');
    await h.insert('user_businesses', {business_id: w.business.id, user_id: next.id, is_customer: true, enabled: true});
    for (const [i, customer] of [w.customer, next].entries()) {
        const res = await book(w, at(day(), `${10 + i * 2}:00`), {actor: customer});
        assert.equal(res.status, 201, res.text);
        const bookingId = Number(res.body.data.id);
        await h.finishBooking({id: bookingId});
        const review = await h.api('POST', '/reviews', {token: customer.token, body: {data: {attributes: {
            business_id: w.business.id, venue_id: w.venue.id, booking_id: bookingId, employee_id: w.employee.id,
            service_id: w.service.id, rating: 5, comments: `Synthetic review ${i + 1}`,
        }}}});
        assert.equal(review.status, 201, review.text);
    }
    const base = `/reviews?business_id=${w.business.id}&customer_id=${w.customer.id}`;
    const service = `service_id=${w.service.id}`;
    const employee = `employee_id=${w.employee.id}`;
    for (const filters of [service, employee, `${service}&${employee}`]) {
        const result = await h.api('GET', `${base}&${filters}`);
        assert.equal(result.status, 200, result.text);
        assert.deepEqual(result.body.data.map(({attributes}) => attributes.comments), ['Synthetic review 1']);
    }
    assert.deepEqual((await h.api('GET', `${base}&service_id=${w.short.id}&${employee}`)).body.data, []);
    assert.deepEqual((await h.api('GET', `/reviews?business_id=${w.other.business.id}&${service}`)).body.data, []);
});

test('CB-11 a new review uses its completed appointment and accepts former staff on a multi-service visit', async () => {
    const w = await f.world();
    const other = await f.addVenue(w);
    await f.addSchedule(w, w.manager, w.venue, ['09:00', '17:00']);
    const date = day(-2);
    const booking = await book(w, at(date, '10:00'), {actor: w.owner, attributes: {customer_id: w.customer.id}, items: [
        f.itemAttributes(w, at(date, '10:00')), f.itemAttributes(w, at(date, '11:00'), {service: w.short, employee: w.manager}),
    ]});
    assert.equal(booking.status, 201, booking.text);
    const formerStaff = await h.api('DELETE', `/users/${w.manager.id}`, {
        token: w.owner.token, headers: {business_id: String(w.business.id)},
    });
    assert.equal(formerStaff.status, 204, formerStaff.text);
    const attributes = {business_id: w.business.id, booking_id: booking.body.data.id,
        employee_id: w.manager.id, service_id: w.short.id, rating: 5};
    const save = (extra, actor = w.customer) =>
        h.api('POST', '/reviews', {token: actor.token, body: {data: {attributes: {...attributes, ...extra}}}});
    for (const invalid of [{venue_id: other.id}, {service_id: w.service.id}, {employee_id: w.employee.id}]) {
        const refused = await save(invalid);
        assert.equal(refused.status, 400, refused.text);
    }
    assert.equal((await save({}, w.other.customer)).status, 403);
    assert.deepEqual(await h.knex('reviews'), []);
    const review = await save({});
    assert.equal(review.status, 201, review.text);
    assert.equal(review.body.data.attributes.venue_id, w.venue.id);
    const reviews = async (venue, extra = '') => {
        const res = await h.api('GET', `/reviews?business_id=${w.business.id}&venue_id=${venue.id}${extra}`);
        assert.equal(res.status, 200, res.text);
        return res.body.data.map(({id}) => id);
    };
    assert.deepEqual(await reviews(other), []);
    assert.deepEqual(await reviews(other, `&service_id=${w.short.id}`), []);
    assert.deepEqual(await reviews(w.venue), [review.body.data.id]);
    assert.deepEqual(await reviews(w.venue, `&service_id=${w.short.id}&employee_id=${w.manager.id}`), [review.body.data.id]);
    assert.deepEqual(await reviews(w.venue, `&service_id=${w.service.id}&employee_id=${w.manager.id}`), []);
});

test('CB-12 service-specific shifts are refused on creation and updates, with legacy shifts readable', async () => {
    const w = await f.world();
    const stored = await h.knex('employee_schedules').where({employee_id: w.employee.id}).first();
    const path = `/employee-schedules/${stored.id}`;
    const create = await h.api('POST', '/employee-schedules', {token: w.owner.token, body: {data: {attributes: {
        business_id: w.business.id, venue_id: w.venue.id, employee_id: w.employee.id, service_id: w.short.id,
        ...f.hours(['09:00', '17:00']),
    }}}});
    const update = await patch(w.owner, path, {service_id: w.short.id});
    for (const response of [create, update]) {
        assert.equal(response.status, 400, response.text);
        assert.match(response.body.error, /service-specific/i);
    }
    assert.deepEqual(await h.knex('employee_schedules'), [stored]);

    await h.knex('employee_schedules').where({id: stored.id}).update({service_id: w.short.id});
    const legacy = await h.api('GET', path, {token: w.owner.token});
    assert.equal(legacy.body.data.attributes.service_id, w.short.id);
    assert.equal((await patch(w.owner, path, {service_id: w.short.id, monday1_end: '18:00'})).status, 200);
    assert.equal((await patch(w.owner, path, {service_id: w.service.id})).status, 400);
    assert.equal((await book(w, at(day(), '09:00'))).status, 201);
    assert.equal((await book(w, at(day(), '11:00'), {service: w.short})).status, 201);
    assert.equal((await patch(w.owner, path, {service_id: null})).body.data.attributes.service_id, null);
});

test('legacy review venue filters retain their established behavior', async () => {
    const w = await f.world();
    const reviewVenue = await f.addVenue(w);
    const booking = await book(w, at(day(), '10:00'));
    assert.equal(booking.status, 201, booking.text);
    const bookingId = Number(booking.body.data.id);
    await h.finishBooking({id: bookingId});
    // Older versions accepted a venue different from the one on the booking.
    const review = await h.insert('reviews', {
        business_id: w.business.id, venue_id: reviewVenue.id, booking_id: bookingId, employee_id: w.employee.id,
        service_id: w.service.id, customer_id: w.customer.id, rating: 5,
    });
    const ids = async (filters) => {
        const res = await h.api('GET', `/reviews?business_id=${w.business.id}&${filters}`);
        assert.equal(res.status, 200, res.text);
        return res.body.data.map(({id}) => id);
    };
    const stored = `venue_id=${reviewVenue.id}`;
    const item = `venue_id=${w.venue.id}`;
    const service = `service_id=${w.service.id}`;
    const employee = `employee_id=${w.employee.id}`;
    const customer = `customer_id=${w.customer.id}`;
    const expected = [review.id];
    assert.deepEqual(await ids(stored), expected);
    assert.deepEqual(await ids(item), []);
    assert.deepEqual(await ids(service), expected);
    assert.deepEqual(await ids(employee), expected);
    assert.deepEqual(await ids(customer), expected);
    assert.deepEqual(await ids(`${item}&${service}`), expected);
    assert.deepEqual(await ids(`${stored}&${service}`), []);
    assert.deepEqual(await ids(`${item}&${employee}`), expected);
    assert.deepEqual(await ids(`${item}&${service}&${employee}&${customer}`), expected);
    assert.deepEqual(await ids(`${item}&${service}&${employee}&customer_id=${w.other.customer.id}`), []);
});

test('concurrent room requests in both participant orders reuse one room', async () => {
    const w = await f.world();
    const open = (actor, recipient) => h.api('POST', '/message-rooms', {token: actor.token, body: {data: {
        attributes: {business_id: w.business.id},
        relationships: {users: {data: [{id: recipient.id}]}},
    }}});
    const results = await Promise.all(Array.from({length: 8}, (_, index) =>
        index % 2 ? open(w.employee, w.customer) : open(w.customer, w.employee)));
    for (const result of results) assert.equal(result.status, 201, result.text);
    const [room] = await h.knex('message_rooms').where({business_id: w.business.id});
    assert.equal(new Set(results.map(({body}) => Number(body.data.id))).size, 1);
    assert.equal(Number(results[0].body.data.id), room.id);
    assert.equal((await h.knex('message_rooms').where({business_id: w.business.id})).length, 1);
    assert.equal((await h.knex('room_users').where({room_id: room.id})).length, 2);
});
