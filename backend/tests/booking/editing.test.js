'use strict';
// Changing a booking as a whole: its services, who does them, when, where, and how it is paid.
const {test, before, after, beforeEach} = require('node:test');
const assert = require('node:assert');
const {h, world, addVenue, addSchedule, day, at, plus, itemAttributes, book, patch, available, overlaps} = require('./fixtures');

let w;
before(h.start);
after(h.stop);
beforeEach(async () => { w = await world(); });

const row = (table, id) => h.knex(table).where({id}).first();
const itemsOf = (booking) => h.knex('booking_items').where({booking_id: booking.id}).orderBy('start_at');
const ten = () => at(day(), '10:00');

async function booked(options) {
    const res = await book(w, ten(), options);
    assert.strictEqual(res.status, 201, res.text);
    return row('bookings', res.body.data.id);
}

// `items` are [id or null, attributes].
const edit = (booking, items, {actor = w.manager, ...attributes} = {}) => h.api('PATCH', `/bookings/${booking.id}`, {
    token: actor.token,
    body: {data: {attributes, booking_items: items.map(([id, itemData]) => ({data: {...(id ? {id: String(id)} : {}), attributes: itemData}}))}},
});
const summary = async (booking) => (await itemsOf(booking)).map((i) => [i.service_id, i.employee_id, i.start_at.toISOString(), i.end_at.toISOString()]);
const assertStatus = (res, status) => assert.strictEqual(res.status, status, res.text);

async function letManagerWork() {
    await addSchedule(w, w.manager, w.venue, ['09:00', '17:00']);
}

test('a service is replaced, one is added, and somebody else does them', async () => {
    await letManagerWork();
    const booking = await booked();
    const [item] = await itemsOf(booking);
    const start = at(day(), '14:00');
    const res = await edit(booking, [
        [item.id, itemAttributes(w, start, {service: w.short, employee: w.manager})],
        [null, itemAttributes(w, plus(start, 30), {employee: w.manager})],
    ]);
    assertStatus(res, 200);
    assert.deepStrictEqual(await summary(booking), [
        [w.short.id, w.manager.id, start, plus(start, 30)],
        [w.service.id, w.manager.id, plus(start, 30), plus(start, 90)],
    ]);
    const saved = await row('bookings', booking.id);
    assert.deepStrictEqual([saved.start_at.toISOString(), saved.end_at.toISOString(), saved.amount_in_cents], [start, plus(start, 90), 6500]);
    assert.strictEqual(res.body.data.attributes.amount_in_cents, 6500);
    assert.strictEqual(res.body.included.length, 2);
    // The first employee is free again.
    assert.deepStrictEqual(await available(w, day()), [[at(day(), '09:00'), at(day(), '17:00')]]);
});

test('an edit is saved as a whole or not at all', async () => {
    const booking = await booked();
    await booked({actor: w.manager, items: [itemAttributes(w, at(day(), '13:00'))]});
    const [item] = await itemsOf(booking);
    const stored = await summary(booking);
    const res = await edit(booking, [
        [item.id, itemAttributes(w, at(day(), '11:00'))],
        [null, itemAttributes(w, at(day(), '13:00'), {service: w.short})],
    ], {comments: 'changed'});
    assertStatus(res, 409);
    assert.deepStrictEqual(await summary(booking), stored);
    assert.strictEqual((await row('bookings', booking.id)).comments, null);
    assert.deepStrictEqual(await overlaps(), []);
});

test('two services change places', async () => {
    const booking = await booked({items: [itemAttributes(w, ten()), itemAttributes(w, plus(ten(), 60), {service: w.short})]});
    const [first, second] = await itemsOf(booking);
    assertStatus(await edit(booking, [
        [first.id, itemAttributes(w, plus(ten(), 30))],
        [second.id, itemAttributes(w, ten(), {service: w.short})],
    ]), 200);
    assert.deepStrictEqual((await summary(booking)).map(([service]) => service), [w.short.id, w.service.id]);
});

test('resending what is stored changes neither the price nor the times, whatever has changed since', async () => {
    const booking = await booked({actor: w.manager, attributes: {customer_id: w.customer.id, amount_in_cents: 4000}});
    const [item] = await itemsOf(booking);
    await h.knex('services').where({id: w.service.id}).update({price_in_cents: 9900});
    await h.knex('employee_schedules').del();
    assertStatus(await edit(booking, [[item.id, itemAttributes(w, ten())]], {comments: 'window seat', amount_in_cents: 4000}), 200);
    const saved = await row('bookings', booking.id);
    assert.deepStrictEqual([saved.amount_in_cents, saved.comments], [4000, 'window seat']);
    assert.strictEqual((await itemsOf(booking))[0].price_in_cents, 5000);
});

test('an agreed price moves by what the services differ, unless another one is agreed', async () => {
    const booking = await booked({actor: w.manager, attributes: {customer_id: w.customer.id, amount_in_cents: 4000}});
    const [item] = await itemsOf(booking);
    const both = [[item.id, itemAttributes(w, ten())], [null, itemAttributes(w, plus(ten(), 60), {service: w.short})]];
    assertStatus(await edit(booking, both, {amount_in_cents: 4000}), 200);
    assert.strictEqual((await row('bookings', booking.id)).amount_in_cents, 5500);
    assertStatus(await edit(booking, [[item.id, itemAttributes(w, ten())]], {amount_in_cents: 3000}), 200);
    assert.strictEqual((await row('bookings', booking.id)).amount_in_cents, 3000);
    assert.strictEqual((await itemsOf(booking)).length, 1);
});

test('a booking moves to another venue with its services', async () => {
    const venue = await addVenue(w);
    await addSchedule(w, w.employee, venue, ['18:00', '20:00']);
    const booking = await booked();
    const [item] = await itemsOf(booking);
    assertStatus(await edit(booking, [[item.id, itemAttributes(w, ten())]], {venue_id: venue.id}), 409);
    assertStatus(await edit(booking, [[item.id, itemAttributes(w, at(day(), '18:00'))]], {venue_id: venue.id}), 200);
    assert.strictEqual((await itemsOf(booking))[0].venue_id, venue.id);
    assert.strictEqual((await row('bookings', booking.id)).venue_id, venue.id);
});

test('a booking may be moved to a time that overlaps its present one', async () => {
    const booking = await booked();
    const query = `&except_booking_id=${booking.id}`;
    const url = `/bookings/get/available?business_id=${w.business.id}&venue_id=${w.venue.id}&start_date=${day()}&end_date=${day()}${query}`;
    const res = await h.api('GET', url, {token: w.employee.token});
    const {availableTimes} = res.body.data[0].venues[w.venue.id].employee[w.employee.id];
    assert.deepStrictEqual(availableTimes.map((t) => [t.startAt, t.endAt]), [[at(day(), '09:00'), at(day(), '17:00')]]);
    // Whose time it is, is only for staff to know.
    for (const token of [undefined, w.customer.token, w.other.owner.token]) assertStatus(await h.api('GET', url, {token}), 403);

    const [item] = await itemsOf(booking);
    assertStatus(await edit(booking, [[item.id, itemAttributes(w, at(day(), '10:30'))]]), 200);
});

test('only staff change services, and only management takes one off', async () => {
    const booking = await booked({items: [itemAttributes(w, ten()), itemAttributes(w, plus(ten(), 60), {service: w.short})]});
    const [first, second] = await itemsOf(booking);
    const stored = await summary(booking);
    assertStatus(await edit(booking, [[first.id, itemAttributes(w, at(day(), '15:00'))]], {actor: w.customer}), 200);
    assertStatus(await edit(booking, [[first.id, itemAttributes(w, ten())]], {actor: w.employee}), 403);
    assertStatus(await edit(booking, [[first.id, itemAttributes(w, ten())]], {actor: w.other.owner}), 403);
    assert.deepStrictEqual(await summary(booking), stored);
    assertStatus(await edit(booking, [[first.id, itemAttributes(w, ten())], [second.id, itemAttributes(w, plus(ten(), 60))]], {actor: w.employee}), 403);
    assert.deepStrictEqual(await summary(booking), stored);
    assertStatus(await edit(booking, [[first.id, itemAttributes(w, ten())], [second.id, itemAttributes(w, plus(ten(), 90), {service: w.short})]], {actor: w.employee}), 200);
});

test('an employee can not take a service off by putting another in its place', async () => {
    const booking = await booked();
    const [item] = await itemsOf(booking);
    const stored = await summary(booking);
    const other = itemAttributes(w, ten(), {service: w.short});
    const {employee} = w;
    // The stored item left out, or turned into something else: as a whole, or on its own.
    assertStatus(await edit(booking, [[null, other]], {actor: employee}), 403);
    assertStatus(await edit(booking, [[null, itemAttributes(w, ten())]], {actor: employee}), 403);
    assertStatus(await edit(booking, [[null, other], [null, itemAttributes(w, at(day(), '14:00'))]], {actor: employee}), 403);
    assertStatus(await edit(booking, [[item.id, other]], {actor: employee}), 403);
    assertStatus(await patch(employee, `/booking-items/${item.id}`, {service_id: w.short.id}), 403);
    assert.deepStrictEqual(await summary(booking), stored);
    assert.deepStrictEqual((await itemsOf(booking)).map(({id}) => id), [item.id]);
    assert.strictEqual((await row('bookings', booking.id)).amount_in_cents, 5000);

    // A manager may.
    assertStatus(await edit(booking, [[null, other]]), 200);
    const [replaced] = await itemsOf(booking);
    assertStatus(await patch(w.manager, `/booking-items/${replaced.id}`, {service_id: w.service.id}), 200);
});

test('an employee still moves a service, gives it to somebody else, comments on it and adds one', async () => {
    await letManagerWork();
    const booking = await booked();
    const [item] = await itemsOf(booking);
    const start = at(day(), '13:00');
    assertStatus(await edit(booking, [[item.id, itemAttributes(w, start, {employee: w.manager, comments: 'moved'})],
        [null, itemAttributes(w, plus(start, 60), {service: w.short})]], {actor: w.employee}), 200);
    assert.deepStrictEqual((await summary(booking)).map(([service, employee]) => [service, employee]),
        [[w.service.id, w.manager.id], [w.short.id, w.employee.id]]);
    // Clients send back the service they know.
    assertStatus(await patch(w.employee, `/booking-items/${item.id}`, {service_id: w.service.id, start_at: at(day(), '11:00')}), 200);
});

test('services and people of another business are refused', async () => {
    const booking = await booked();
    const [item] = await itemsOf(booking);
    for (const foreign of [{service: w.other.service}, {employee: w.other.employee}, {employee: w.customer}]) {
        assertStatus(await edit(booking, [[item.id, itemAttributes(w, ten(), foreign)]]), 403);
    }
});

test('an edit that started from other services, or from none, is refused', async () => {
    const booking = await booked();
    const other = await booked({items: [itemAttributes(w, at(day(), '14:00'))]});
    const [item] = await itemsOf(booking);
    const [foreign] = await itemsOf(other);
    for (const items of [[[foreign.id, itemAttributes(w, ten())]], [[999999, itemAttributes(w, ten())]],
        [[item.id, itemAttributes(w, ten())], [item.id, itemAttributes(w, plus(ten(), 60))]]]) {
        assertStatus(await edit(booking, items), 409);
    }
    assertStatus(await edit(booking, []), 400);
    assert.strictEqual((await itemsOf(booking)).length, 1);
});

test('a cancelled booking takes comments, but no other services or payment', async () => {
    const booking = await booked();
    const [item] = await itemsOf(booking);
    assertStatus(await h.api('DELETE', `/bookings/${booking.id}`, {token: w.manager.token}), 204);
    assertStatus(await edit(booking, [[null, itemAttributes(w, at(day(), '15:00'))]]), 409);
    assertStatus(await patch(w.manager, `/bookings/${booking.id}`, {payment_method_type: 'card'}), 409);
    assertStatus(await patch(w.manager, `/bookings/${booking.id}`, {amount_in_cents: 1}), 409);
    assertStatus(await patch(w.manager, `/bookings/${booking.id}`, {comments: 'no show', amount_in_cents: 5000, payment_method_type: 'cash'}), 200);
    assert.ok((await row('booking_items', item.id)).cancelled_at);
});

// ---- Payment ----

const pay = (booking) => h.insert('transactions', {business_id: w.business.id, user_id: w.customer.id, booking_id: booking.id,
    active_booking_id: booking.id, amount_in_cents: 5000, payment_method_type: 'card', stripe_payment_intent_id: 'pi_1',
    stripe_status: 'succeeded', stripe_cleared: true});

test('a paid booking keeps its price and payment type; its times and staff still change', async () => {
    await letManagerWork();
    const booking = await booked({attributes: {payment_method_type: 'card'}});
    await pay(booking);
    const [item] = await itemsOf(booking);
    assertStatus(await edit(booking, [[item.id, itemAttributes(w, ten(), {service: w.short})]]), 409);
    assertStatus(await patch(w.manager, `/bookings/${booking.id}`, {amount_in_cents: 1}), 409);
    assertStatus(await patch(w.manager, `/bookings/${booking.id}`, {payment_method_type: 'cash'}), 409);
    assertStatus(await patch(w.customer, `/bookings/${booking.id}`, {payment_method_type: 'cash'}), 409);
    assertStatus(await edit(booking, [[item.id, itemAttributes(w, at(day(), '14:00'), {employee: w.manager})]],
        {amount_in_cents: 5000, payment_method_type: 'card'}), 200);
    const saved = await row('bookings', booking.id);
    assert.deepStrictEqual([saved.amount_in_cents, saved.payment_method_type], [5000, 'card']);
});

test('a customer whose card did not work pays at the venue instead', async () => {
    const booking = await booked({attributes: {payment_method_type: 'card'}});
    const attempt = await h.insert('transactions', {business_id: w.business.id, user_id: w.customer.id, booking_id: booking.id,
        active_booking_id: booking.id, amount_in_cents: 5000, payment_method_type: 'card', stripe_payment_intent_id: 'pi_1',
        stripe_status: 'requires_action'});
    h.on('stripe.paymentIntents.retrieve', async () => ({id: 'pi_1', status: 'requires_action'}));
    h.on('stripe.paymentIntents.cancel', async () => ({id: 'pi_1', status: 'canceled'}));
    const cancelled = h.called('stripe.paymentIntents.cancel').length;
    assertStatus(await patch(w.customer, `/bookings/${booking.id}`, {payment_method_type: 'cash'}), 200);
    assert.strictEqual((await row('bookings', booking.id)).payment_method_type, 'cash');
    assert.strictEqual(h.called('stripe.paymentIntents.cancel').length, cancelled + 1);
    assert.strictEqual(await row('transactions', attempt.id), undefined);

    // Not back to a card, and not for somebody else.
    assertStatus(await patch(w.customer, `/bookings/${booking.id}`, {payment_method_type: 'card'}), 200);
    assert.strictEqual((await row('bookings', booking.id)).payment_method_type, 'cash');
    assertStatus(await patch(w.other.customer, `/bookings/${booking.id}`, {payment_method_type: 'cash'}), 403);
});

test('staff can not ask for a card payment that the business does not take', async () => {
    const booking = await booked();
    await h.knex('businesses').where({id: w.business.id}).update({stripe_account_id: null});
    assertStatus(await patch(w.manager, `/bookings/${booking.id}`, {payment_method_type: 'card'}), 400);
    assert.strictEqual((await row('bookings', booking.id)).payment_method_type, 'cash');
});

// [address, subject, text] of the mails since the last call.
function mails() {
    const sent = h.called('mail.send').map(({args: [{to, subject, text}]}) => [to, subject, text]);
    h.calls.length = 0;
    return sent;
}
const told = () => mails().map(([to, subject]) => [to, subject]);

test('whoever is replaced, takes over or stays on a booking is told just that', async () => {
    await letManagerWork();
    const booking = await booked({items: [itemAttributes(w, ten()), itemAttributes(w, plus(ten(), 60), {service: w.short})]});
    const [first, second] = await itemsOf(booking);
    assert.deepStrictEqual(told(), [[w.employee.email, 'New Booking']]);

    // One service goes to the manager: both have something to do.
    const later = at(day(), '14:00');
    assertStatus(await edit(booking, [
        [first.id, itemAttributes(w, later)],
        [second.id, itemAttributes(w, plus(later, 60), {service: w.short, employee: w.manager})],
    ]), 200);
    assert.deepStrictEqual(told(), [[w.manager.email, 'New Booking'], [w.employee.email, 'Booking update']]);

    // The other one, too. The employee learns which appointment is off, not when the new one is.
    const evening = at(day(), '15:00');
    assertStatus(await edit(booking, [
        [first.id, itemAttributes(w, evening, {employee: w.manager})],
        [second.id, itemAttributes(w, plus(evening, 60), {service: w.short, employee: w.manager})],
    ]), 200);
    const [[to, subject, text], ...others] = mails();
    assert.deepStrictEqual([to, subject], [w.employee.email, 'Booking reassigned']);
    assert.match(text, /14:00 - 15:30/);
    assert.doesNotMatch(text, /15:00/);
    assert.deepStrictEqual(others.map((mail) => mail.slice(0, 2)), [[w.manager.email, 'Booking update']]);
});

test('a refused change is not announced', async () => {
    const booking = await booked();
    const [item] = await itemsOf(booking);
    mails();
    // The manager has no shift.
    assertStatus(await edit(booking, [[item.id, itemAttributes(w, ten(), {employee: w.manager})]]), 409);
    assert.deepStrictEqual(told(), []);
});

test('changing a single service of a booking tells the same people', async () => {
    await letManagerWork();
    const booking = await booked();
    const [item] = await itemsOf(booking);
    mails();
    const change = (method, url, attributes) => h.api(method, url, {token: w.manager.token, body: {data: {attributes}}});
    assertStatus(await change('PATCH', `/booking-items/${item.id}`, {comments: 'only a note'}), 200);
    assert.deepStrictEqual(told(), []);
    assertStatus(await change('PATCH', `/booking-items/${item.id}`, {employee_id: w.manager.id}), 200);
    assert.deepStrictEqual(told(), [[w.employee.email, 'Booking reassigned'], [w.manager.email, 'New Booking']]);

    const added = await change('POST', '/booking-items',
        {booking_id: booking.id, ...itemAttributes(w, plus(ten(), 60), {service: w.short})});
    assertStatus(added, 201);
    assert.deepStrictEqual(told(), [[w.employee.email, 'New Booking'], [w.manager.email, 'Booking update']]);
    assertStatus(await change('DELETE', `/booking-items/${added.body.data.id}`), 204);
    assert.deepStrictEqual(told(), [[w.employee.email, 'Booking reassigned'], [w.manager.email, 'Booking update']]);
});
