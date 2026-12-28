'use strict';
// The restrictions must not break what each role is meant to do.
const test = require('node:test');
const assert = require('node:assert');
const h = require('./harness');

let w;
test.before(async () => { await h.start(); });
test.beforeEach(async () => { w = await h.seed(); });
test.after(h.stop);

async function ok(method, actor, url, attributes, extra = {}) {
    const body = attributes === undefined ? undefined : {data: {attributes, ...extra}};
    const res = await h.api(method, url, {token: actor && actor.token, body});
    assert.ok(res.status < 300, `${method} ${url} -> ${res.status} ${res.text.slice(0, 500)}`);
    return res;
}
const count = async (table, where = {}) => (await h.knex(table).where(where)).length;

test('owner manages venues, services, faqs, legal documents and schedules', async () => {
    const {a} = w;
    const id = a.business.id;
    const {id: _, ...venue} = await h.knex('venues').where({id: a.venue.id}).first();
    delete venue.created_at;
    delete venue.updated_at;
    await ok('POST', a.owner, '/venues', {...venue, display_name: 'Second'});
    await ok('PATCH', a.manager, `/venues/${a.venue.id}`, {business_id: id, display_name: 'Renamed venue'},
        {relationships: {employees: {data: [{type: 'users', id: a.employee.id}]}, services: {data: [{type: 'services', id: a.service.id}]}}});
    await ok('GET', a.owner, `/venues/${a.venue.id}?include[]=employees&include[]=managers&include[]=services`);
    await ok('POST', a.admin, '/services', {business_id: id, display_name: 'Second service', description: 'd', duration_in_minutes: 30, price_in_cents: 100});
    await ok('PATCH', a.owner, `/services/${a.service.id}`, {business_id: id, display_name: 'Renamed service'},
        {relationships: {employees: {data: [{type: 'users', id: a.employee.id}]}, venues: {data: [{type: 'venues', id: a.venue.id}]}}});
    await ok('GET', a.owner, `/services?business_id=${id}&include[]=employees&include[]=venues`);
    await ok('GET', null, `/services/${a.service.id}?include[]=employees`);

    await ok('POST', a.manager, '/faqs', {business_id: id, question: 'q', answer: 'a'});
    const faq = await h.knex('faqs').first();
    await ok('PATCH', a.manager, `/faqs/${faq.id}`, {business_id: id, answer: 'b'});
    await ok('DELETE', a.owner, `/faqs/${faq.id}`);

    const doc = await h.insert('legal_documents', {business_id: id, terms_of_service: 'T', privacy_policy: 'P', about_business: 'A'});
    await ok('GET', a.customer, `/legal-documents/${doc.id}`);
    await ok('PATCH', a.owner, `/legal-documents/${doc.id}`, {business_id: id, terms_of_service: 'new'});

    await ok('POST', a.manager, '/employee-schedules', {business_id: id, venue_id: a.venue.id, employee_id: a.employee.id, monday1_start: '09:00', monday1_end: '17:00'});
    const schedule = await h.knex('employee_schedules').first();
    await ok('PATCH', a.manager, `/employee-schedules/${schedule.id}`, {business_id: id, monday1_start: '08:00'});
    await ok('GET', a.customer, `/employee-schedules?employee_id=${a.employee.id}`);
    await ok('DELETE', a.manager, `/employee-schedules/${schedule.id}`);
});

test('owner reads and updates the business', async () => {
    const {a} = w;
    await ok('GET', a.owner, '/businesses');
    await ok('GET', a.manager, `/businesses/${a.business.id}?include[]=employees&include[]=managers&include[]=venues`);
    await ok('PATCH', a.admin, `/businesses/${a.business.id}`, {display_name: 'N', url_handle: 'new-handle', country: 'US'});
    assert.strictEqual((await h.knex('businesses').where({id: a.business.id}).first()).url_handle, 'new-handle');
});

test('customers and staff keep their booking actions', async () => {
    const {a} = w;
    const id = a.business.id;
    await ok('GET', a.customer, `/bookings?business_id=${id}`);
    await ok('GET', a.customer, `/bookings/${a.booking.id}`);
    await ok('GET', a.customer, `/booking-items?booking_id=${a.booking.id}`);
    await ok('GET', a.employee, `/booking-items/${a.bookingItem.id}`);
    await ok('GET', a.employee, `/bookings?business_id=${id}&employee_id=${a.employee.id}`);
    await ok('PATCH', a.customer, `/bookings/${a.booking.id}`, {business_id: id, comments: 'see you'});
    await ok('PATCH', a.employee, `/bookings/${a.booking.id}`, {business_id: id, color_code: '#000000'});
    const booking = await h.knex('bookings').where({id: a.booking.id}).first();
    assert.deepStrictEqual([booking.comments, booking.color_code], ['see you', '#000000']);
    // A booking with no recorded payment can simply be cancelled (no refund to make).
    await h.knex('transactions').where({booking_id: a.booking.id}).del();
    await ok('DELETE', a.customer, `/bookings/${a.booking.id}`);
    assert.ok((await h.knex('bookings').where({id: a.booking.id}).first()).cancelled_at);
});

test('payments, cards and payouts for the people they belong to', async () => {
    const {a} = w;
    const id = a.business.id;
    await ok('GET', a.manager, `/transactions/${a.transaction.id}`);
    await ok('GET', a.customer, `/transactions/${a.transaction.id}`);
    await ok('GET', a.customer, `/payment-methods?business_id=${id}`);
    await ok('GET', a.customer, `/payment-methods/${a.paymentMethod.id}`);
    h.on('stripe.paymentMethods.retrieve', async () => ({card: {last4: '1111'}}));
    await ok('POST', a.customer, '/payment-methods', {business_id: id, stripe_payment_method_id: 'pm_new', payment_method_type: 'card'});
    assert.strictEqual(await count('payment_methods', {user_id: a.customer.id}), 2);

    await ok('POST', a.admin, '/payout-methods', {business_id: id, stripe_payout_method_token: 'btok_1', last_digits: '6789',
        account_holder_name: 'X', account_holder_type: 'individual', country: 'US', currency: 'usd', payment_method_type: 'iban'});
    const payout = await h.knex('payout_methods').first();
    await ok('GET', a.owner, `/payout-methods/${payout.id}`);
    await ok('DELETE', a.owner, `/payout-methods/${payout.id}`);
});

test('message cursors bound history and updates without changing the legacy room query', async () => {
    const {a} = w;
    const businessId = a.business.id;
    const {body: {data: {id: roomId}}} = await ok('POST', a.employee, '/message-rooms',
        {business_id: businessId}, {relationships: {users: {data: [{id: a.customer.id}]}}});
    const url = '/messages?business_id=' + businessId + '&room_id=' + roomId;
    const send = async (message_body) => (await ok('POST', a.customer, '/messages',
        {business_id: businessId, room_id: roomId, message_body})).body.data.id;
    const ids = (body) => body.data.map(({id}) => id);
    const sent = await Promise.all(['one', 'two', 'three', 'four', 'five'].map(send));
    sent.sort((first, second) => first - second);
    // Identical timestamps still yield a stable order in both directions.
    await h.knex('messages').where({room_id: roomId}).update({created_at: new Date(0)});
    const read = async (query = '') => (await ok('GET', a.employee, url + query)).body;

    const legacy = await read('&last_message=' + sent[3]);
    assert.deepStrictEqual(ids(legacy), sent);
    assert.ok(!Object.hasOwn(legacy, 'meta'));

    const latest = await read('&page_size=2');
    assert.deepStrictEqual(ids(latest), sent.slice(3));
    assert.deepStrictEqual(latest.meta, {has_more: true});
    assert.ok(latest.data.every(({attributes}) => attributes.status === 1));
    const older = await read('&page_size=2&before_id=' + sent[3]);
    assert.deepStrictEqual(ids(older), sent.slice(1, 3));
    assert.strictEqual(older.meta.has_more, true);
    assert.strictEqual((await read('&page_size=2&before_id=' + sent[1])).meta.has_more, false);

    await ok('GET', a.employee, '/message-rooms/' + roomId);
    const update = await read('&page_size=2&after_id=' + sent[0]);
    assert.deepStrictEqual(ids(update), sent.slice(1, 3));
    assert.ok(update.data.every(({attributes}) => attributes.status === 2));
    assert.strictEqual(update.meta.has_more, true);
    const empty = await read('&after_id=' + sent[4]);
    assert.deepStrictEqual(empty, {data: [], included: [], meta: {has_more: false}});
    const fresh = await send('new');
    const next = await read('&after_id=' + sent[4]);
    assert.deepStrictEqual(ids(next), [fresh]);
    assert.strictEqual(next.data[0].attributes.status, 1);

    assert.strictEqual((await h.api('GET', url + '&page_size=101', {token: a.employee.token})).status, 400);
    assert.strictEqual((await h.api('GET', url + '&after_id=0&before_id=' + fresh,
        {token: a.employee.token})).status, 400);
    assert.strictEqual((await h.api('GET', url + '&after_id=0', {token: a.manager.token})).status, 404);
});

test('messages, notifications, reviews, images and devices', async () => {
    const {a} = w;
    const id = a.business.id;
    const room = await ok('POST', a.employee, '/message-rooms', {business_id: id, title: 't'},
        {relationships: {users: {data: [{id: a.customer.id}]}}});
    const roomId = room.body.data.id;
    const sent = await h.api('POST', '/messages', {token: a.customer.token, body: {data: {attributes: {room_id: roomId, business_id: id, message_body: 'hi'}}}});
    assert.ok(sent.status < 300 && !sent.text.includes('$2a$'), sent.text);
    const list = await ok('GET', a.employee, `/messages?business_id=${id}&room_id=${roomId}`);
    assert.ok(list.text.includes('hi') && !list.text.includes('$2a$'), list.text);
    await ok('GET', a.customer, `/message-rooms?business_id=${id}`);

    await ok('POST', a.manager, '/notifications', {business_id: id, push_title: 't', push_message: 'm', email_subject: 's', email_body: 'b', is_email: true, user_ids: JSON.stringify([a.customer.id])});
    const notification = await h.knex('notifications').first();
    await h.waitForDelivery(notification.id);
    const seen = await ok('GET', a.manager, `/notifications/${notification.id}`);
    assert.ok(!seen.text.includes('$2a$'));
    await ok('GET', a.customer, `/notifications/${notification.id}`);

    await h.finishBooking(a.booking);
    await ok('POST', a.customer, '/reviews', {business_id: id, venue_id: a.venue.id, service_id: a.service.id, employee_id: a.employee.id, booking_id: a.booking.id, rating: 4, comments: 'good'});
    const review = await h.knex('reviews').first();
    await ok('PATCH', a.customer, `/reviews/${review.id}`, {rating: 5});
    await ok('GET', null, `/reviews?business_id=${id}`);
    await ok('GET', a.owner, `/reviews/${review.id}`);

    await ok('POST', a.employee, '/images', {user_id: a.employee.id, image_url: 'https://ok.test/me.png'});
    const image = await h.knex('images').first();
    await ok('DELETE', a.employee, `/images/${image.id}`);

    await ok('POST', a.customer, '/device-tokens', {business_id: id, platform: 'ios', token: 'mine'});
    const device = await h.knex('device_tokens').where({token: 'mine'}).first();
    await ok('DELETE', a.customer, `/device-tokens/${device.id}`);
});
