'use strict';
const test = require('node:test');
const assert = require('node:assert');
const h = require('./harness');

let w;
test.before(async () => { await h.start(); });
test.beforeEach(async () => { w = await h.seed(); });
test.after(h.stop);

const get = (actor, url, headers) => h.api('GET', url, {token: actor && actor.token, headers});
const send = (method, actor, url, attributes, extra = {}) => h.api(method, url, {token: actor.token, body: {data: {attributes}, ...extra}});
const lacks = (res, ...needles) => needles.forEach((n) => assert.ok(!res.text.includes(n), `response leaks ${n}: ${res.text.slice(0, 600)}`));
const has = (res, needle) => assert.ok(res.text.includes(needle), `expected ${needle} in: ${res.status} ${res.text.slice(0, 600)}`);
const row = (table, id) => h.knex(table).where({id}).first();

// ---- users ----
test('users: another business cannot read a customer', async () => {
    const {a, b, outsider} = w;
    for (const actor of [b.owner, b.customer, outsider]) {
        lacks(await get(actor, `/users/${a.customer.id}`), a.customer.email, a.customer.phone_number);
        lacks(await get(actor, `/users/${a.customer.id}`, {business_id: String(b.business.id)}), a.customer.email);
        lacks(await get(actor, `/users?business_id=${a.business.id}`), a.customer.email);
        lacks(await get(actor, `/users?business_id=${a.business.id}&is_employee=false`), a.customer.email);
    }
});

test('users: staff read their customers; customers do not read each other', async () => {
    const {a} = w;
    const other = await h.createUser('a_customer2');
    await h.knex('user_businesses').insert({user_id: other.id, business_id: a.business.id, is_customer: true});
    for (const actor of [a.owner, a.admin, a.manager, a.employee]) {
        has(await get(actor, `/users?business_id=${a.business.id}&is_customer=true`), a.customer.email);
        has(await get(actor, `/users/${a.customer.id}`, {business_id: String(a.business.id)}), a.customer.email);
    }
    lacks(await get(other, `/users?business_id=${a.business.id}`), a.customer.email);
    lacks(await get(other, `/users?business_id=${a.business.id}&is_customer=true`), a.customer.email);
    lacks(await get(other, `/users/${a.customer.id}`), a.customer.email);
    has(await get(other, `/users?business_id=${a.business.id}&is_employee=true`), a.employee.full_name);
    has(await get(a.customer, `/users/${a.customer.id}`), a.customer.email);
});

test('users: root users and admins cannot be enumerated', async () => {
    const {a, b, outsider} = w;
    for (const url of ['/users?is_owner=true&is_employee=x', '/users?is_app_admin=true&is_employee=x', '/users?is_employee=true']) {
        lacks(await get(outsider, url), a.owner.email, b.owner.email);
    }
});

test('users: include cannot read arbitrary tables', async () => {
    const {a, b} = w;
    for (const include of ['bearer_tokens', 'payment_methods', 'stripe_customers', 'invites']) {
        lacks(await get(b.owner, `/users/${a.customer.id}?include[]=${include}`), a.customer.token, 'pm_a');
        lacks(await get(a.manager, `/users/${a.customer.id}?include[]=${include}`), a.customer.token);
        lacks(await get(a.manager, `/users?business_id=${a.business.id}&include[]=${include}`), a.customer.token, a.owner.token);
    }
});

test('users: visit filters are not injectable', async () => {
    const {a} = w;
    const payload = encodeURIComponent(`1' day OR (select count(*) from pg_sleep(1.5)) > 0 OR count("bookings"."id") > 99 OR current_date > current_date - interval '1`);
    for (const field of ['first_visit', 'last_visit']) {
        const started = Date.now();
        await get(a.manager, `/users?business_id=${a.business.id}&is_customer=true&user_filter[${field}][condition]=%3C&user_filter[${field}][value]=${payload}`);
        assert.ok(Date.now() - started < 1200, `${field} executed injected SQL`);
    }
});

test('users: customer figures and visit filters only cover this business', async () => {
    const {a, b} = await h.seed();
    // The customer of A also visits B, more often and for more money.
    await h.knex('user_businesses').insert({user_id: a.customer.id, business_id: b.business.id, is_customer: true});
    for (const days of [400, 300]) {
        await h.insert('bookings', {business_id: b.business.id, venue_id: b.venue.id, customer_id: a.customer.id,
            start_at: new Date(Date.now() - days * 86400000), end_at: new Date(Date.now() - days * 86400000 + 3600000),
            amount_in_cents: 90000, payment_method_type: 'cash'});
    }
    const list = async (filter, condition, value) => {
        const query = new URLSearchParams({business_id: a.business.id, is_customer: 'true',
            [`user_filter[${filter}][condition]`]: condition, [`user_filter[${filter}][value]`]: value});
        const res = await h.api('GET', `/users?${query}`, {token: a.manager.token});
        assert.strictEqual(res.status, 200, res.text);
        return res.body.data.filter((u) => u.id === a.customer.id).map((u) => u.attributes);
    };
    const [figures] = await list('bookings', '>', 0);
    assert.deepStrictEqual([Number(figures.bookings_count), Number(figures.spendings_in_cents)], [1, 5000]);
    assert.strictEqual(new Date(figures.first_booking_date).getTime(), a.booking.start_at.getTime());
    assert.deepStrictEqual(await list('bookings', '>', 1), []);
    assert.deepStrictEqual(await list('spendings', '>', 100), []);
    assert.deepStrictEqual(await list('first_visit', '<', 100), []);
    // Someone who only ever visited B has no figures here.
    await h.knex('bookings').where({id: a.booking.id}).update({customer_id: b.customer.id});
    const [none] = await list('bookings', '=', 0);
    assert.strictEqual(none.first_booking_date, null);
});

test('users: work for another business does not show in the relations of a person', async () => {
    const {a, b} = await h.seed();
    await h.knex('user_businesses').insert({user_id: a.employee.id, business_id: b.business.id, is_employee: true});
    for (const x of [a, b]) {
        await h.knex('user_services').insert({employee_id: a.employee.id, service_id: x.service.id, business_id: x.business.id});
        await h.knex('user_venues').insert({user_id: a.employee.id, venue_id: x.venue.id, business_id: x.business.id});
        await h.insert('reviews', {business_id: x.business.id, employee_id: a.employee.id, customer_id: x.customer.id,
            venue_id: x.venue.id, service_id: x.service.id, booking_id: x.booking.id, rating: 5, comments: `for ${x.business.display_name}`});
    }
    await h.insert('reviews', {business_id: a.business.id, employee_id: a.employee.id, customer_id: a.customer.id,
        venue_id: a.venue.id, service_id: a.service.id, booking_id: a.booking.id, rating: 1, comments: 'withdrawn', deleted_at: new Date()});
    const include = 'include[]=services&include[]=venues&include[]=reviews';
    for (const url of [`/users?business_id=${a.business.id}&is_employee=true&${include}`, `/users/${a.employee.id}?${include}`]) {
        const res = await h.api('GET', url, {token: a.manager.token, headers: {business_id: String(a.business.id)}});
        assert.ok(res.text.includes('Cut a') && res.text.includes('Venue a') && res.text.includes('for Business a'), res.text);
        assert.ok(!res.text.includes('Cut b') && !res.text.includes('Venue b') && !res.text.includes('for Business b'), `${url} shows business B`);
        assert.ok(!res.text.includes('withdrawn'), 'deleted review');
    }
});

test('payment methods: removing a card never promotes a card of another business', async () => {
    const {a, b} = await h.seed();
    await h.insert('payment_methods', {business_id: b.business.id, user_id: a.customer.id, last_digits: '1111',
        payment_method_type: 'card', stripe_payment_method_id: 'pm_at_b'});
    await h.insert('stripe_customers', {business_id: a.business.id, user_id: a.customer.id, stripe_customer_id: 'cus_a'});
    const res = await h.api('DELETE', `/payment-methods/${a.paymentMethod.id}`, {token: a.customer.token});
    assert.ok(res.status >= 400, res.text);
    assert.deepStrictEqual(h.called('stripe.customers.update'), []);
});

test('users: a manager cannot rewrite relations or read users of another business', async () => {
    const {a, b} = w;
    const res = await h.api('PATCH', `/users/${b.employee.id}`, {token: a.manager.token, body: {
        data: {attributes: {temp_business_id: a.business.id}, relationships: {venues: {data: [{id: a.venue.id, type: 'venue'}]}}},
    }});
    lacks(res, b.employee.email);
    assert.strictEqual((await h.knex('user_venues').where({user_id: b.employee.id})).length, 0);
});

// ---- bookings ----
test('bookings: customers only see their own; other businesses see none', async () => {
    const {a, b} = w;
    const other = await h.createUser('a_customer2');
    await h.knex('user_businesses').insert({user_id: other.id, business_id: a.business.id, is_customer: true});
    lacks(await get(other, `/bookings?business_id=${a.business.id}`), a.customer.email);
    lacks(await get(other, `/bookings?business_id=${a.business.id}&customer_id=${a.customer.id}`), a.customer.email);
    lacks(await get(b.owner, `/bookings?business_id=${a.business.id}`), a.customer.email);
    lacks(await get(b.owner, `/bookings/${a.booking.id}`), a.customer.email);
    lacks(await get(b.owner, `/bookings?business_id=${b.business.id}&venue_id=${a.venue.id}`), a.customer.email);
    lacks(await get(b.employee, `/bookings?business_id=${b.business.id}&employee_id=${a.employee.id}`), a.customer.email);
    has(await get(a.employee, `/bookings?business_id=${a.business.id}`), a.customer.email);
    has(await get(a.customer, `/bookings?business_id=${a.business.id}`), a.customer.email);
});

test('booking items: not readable or writable across businesses', async () => {
    const {a, b, outsider} = w;
    for (const actor of [b.owner, outsider]) {
        lacks(await get(actor, `/booking-items?booking_id=${a.booking.id}`), a.employee.email);
        lacks(await get(actor, `/booking-items/${a.bookingItem.id}`), '"service_id":');
    }
    await send('PATCH', b.manager, `/booking-items/${a.bookingItem.id}`, {business_id: b.business.id, duration_in_minutes: 1});
    await send('POST', outsider, '/booking-items', {business_id: a.business.id, venue_id: a.venue.id, booking_id: a.booking.id, service_id: a.service.id, employee_id: a.employee.id, duration_in_minutes: 5});
    assert.strictEqual((await row('booking_items', a.bookingItem.id)).duration_in_minutes, 60);
    assert.strictEqual((await h.knex('booking_items').where({booking_id: a.booking.id})).length, 1);
});

test('bookings: another business cannot update or delete', async () => {
    const {a, b} = w;
    await send('PATCH', b.manager, `/bookings/${a.booking.id}`, {business_id: b.business.id, comments: 'tampered'});
    await h.api('DELETE', `/bookings/${a.booking.id}`, {token: b.owner.token});
    const after = await row('bookings', a.booking.id);
    assert.deepStrictEqual([after.comments, after.business_id, after.cancelled_at], [null, a.business.id, null]);
});

test('bookings: a customer cannot set price, owner, or payment fields', async () => {
    const {a} = w;
    await send('PATCH', a.customer, `/bookings/${a.booking.id}`, {amount_in_cents: 1, customer_id: a.employee.id, transaction_id: 999, business_id: a.business.id, stripe_refund_id: 'fake'});
    const after = await row('bookings', a.booking.id);
    assert.deepStrictEqual([after.amount_in_cents, after.customer_id, after.transaction_id, after.stripe_refund_id], [5000, a.customer.id, null, null]);
});

test('bookings: a new booking is priced by the server and tied to the caller', async () => {
    const {a, b} = w;
    const day = new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10);
    const start = `${day}T10:00:00.000Z`;
    const end = `${day}T11:00:00.000Z`;
    const hours = {};
    for (const name of ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday']) {
        hours[`${name}1_start`] = '00:00';
        hours[`${name}1_end`] = '23:59';
    }
    await h.insert('employee_schedules', {business_id: a.business.id, venue_id: a.venue.id, employee_id: a.employee.id, ...hours});
    await h.knex('user_services').insert({employee_id: a.employee.id, service_id: a.service.id, business_id: a.business.id});
    await h.knex('service_venues').insert({venue_id: a.venue.id, service_id: a.service.id, business_id: a.business.id});
    await h.insert('user_venues', {business_id: a.business.id, user_id: a.employee.id, venue_id: a.venue.id});
    const attrs = {business_id: a.business.id, venue_id: a.venue.id, customer_id: b.customer.id, amount_in_cents: 1, start_at: start, end_at: end, payment_method_type: 'card', transaction_id: 5};
    const item = {data: {attributes: {business_id: b.business.id, venue_id: b.venue.id, service_id: a.service.id, employee_id: a.employee.id, duration_in_minutes: 60, start_at: start, end_at: end}}};
    const res = await h.api('POST', '/bookings', {token: a.customer.token, body: {data: {attributes: attrs, booking_items: [item]}}});
    assert.strictEqual(res.status, 201, res.text);
    const created = await h.knex('bookings').orderBy('id', 'desc').first();
    assert.deepStrictEqual([created.customer_id, created.amount_in_cents, created.transaction_id], [a.customer.id, 5000, null]);
    const items = await h.knex('booking_items').where({booking_id: created.id});
    assert.deepStrictEqual(items.map((i) => [i.business_id, i.venue_id]), [[a.business.id, a.venue.id]]);
});

test('bookings: services, venues and staff must belong to the business', async () => {
    const {a, b} = w;
    const start = new Date(Date.now() + 6 * 86400000).toISOString();
    const end = new Date(Date.now() + 6 * 86400000 + 3600000).toISOString();
    const item = {data: {attributes: {service_id: b.service.id, employee_id: b.employee.id, duration_in_minutes: 60, start_at: start, end_at: end}}};
    const res = await h.api('POST', '/bookings', {token: a.customer.token, body: {data: {
        attributes: {business_id: a.business.id, venue_id: a.venue.id, start_at: start, end_at: end, payment_method_type: 'card'}, booking_items: [item]}}});
    assert.notStrictEqual(res.status, 201, res.text);
});

// ---- transactions ----
test('transactions: scoped to staff of the business or the paying customer', async () => {
    const {a, b, outsider} = w;
    const other = await h.createUser('a_customer2');
    await h.knex('user_businesses').insert({user_id: other.id, business_id: a.business.id, is_customer: true});
    for (const actor of [b.owner, outsider, other]) {
        lacks(await get(actor, `/transactions?business_id=${a.business.id}`), a.customer.email);
        lacks(await get(actor, `/transactions/${a.transaction.id}`), '"amount_in_cents":5000');
    }
    has(await get(a.manager, `/transactions?business_id=${a.business.id}`), '"amount_in_cents":5000');
    has(await get(a.customer, `/transactions?business_id=${a.business.id}`), '"amount_in_cents":5000');
});

test('transactions: clients cannot forge, edit or delete payment records', async () => {
    const {a, b} = w;
    const forged = {business_id: a.business.id, booking_id: a.booking.id, user_id: a.customer.id, amount_in_cents: 5000, payment_method_type: 'card', stripe_status: 'succeeded', stripe_cleared: true, cleared_at: new Date().toISOString()};
    await send('POST', a.customer, '/transactions', forged);
    await send('POST', b.owner, '/transactions', forged);
    assert.strictEqual((await h.knex('transactions').where({business_id: a.business.id})).length, 1);
    await send('PATCH', b.manager, `/transactions/${a.transaction.id}`, {business_id: b.business.id, amount_in_cents: 1});
    await send('PATCH', a.manager, `/transactions/${a.transaction.id}`, {business_id: a.business.id, amount_in_cents: 1, stripe_cleared: true});
    await h.api('DELETE', `/transactions/${a.transaction.id}`, {token: b.owner.token});
    const after = await row('transactions', a.transaction.id);
    assert.deepStrictEqual([after.amount_in_cents, after.stripe_cleared, after.business_id], [5000, false, a.business.id]);
});

// ---- other business-owned records ----
test('payment methods: private to their holder', async () => {
    const {a, b} = w;
    for (const actor of [b.owner, a.employee]) {
        lacks(await get(actor, `/payment-methods/${a.paymentMethod.id}`), '4242');
        await send('PATCH', actor, `/payment-methods/${a.paymentMethod.id}`, {business_id: actor === a.employee ? a.business.id : b.business.id, last_digits: '0000'});
        await h.api('DELETE', `/payment-methods/${a.paymentMethod.id}`, {token: actor.token});
    }
    const after = await row('payment_methods', a.paymentMethod.id);
    assert.deepStrictEqual([after && after.last_digits, after && after.business_id], ['4242', a.business.id]);
});

test('message rooms: cannot be created with strangers or expose them', async () => {
    const {a, b, outsider} = w;
    for (const actor of [outsider, b.owner]) {
        const res = await h.api('POST', '/message-rooms', {token: actor.token, body: {data: {attributes: {business_id: a.business.id, title: 't'}, relationships: {users: {data: [{id: a.customer.id}]}}}}});
        lacks(res, a.customer.email, a.customer.phone_number);
    }
    const cross = await h.api('POST', '/message-rooms', {token: b.owner.token, body: {data: {attributes: {business_id: b.business.id}, relationships: {users: {data: [{id: a.customer.id}]}}}}});
    lacks(cross, a.customer.email);
    assert.strictEqual((await h.knex('message_rooms')).length, 0);
    const ok = await h.api('POST', '/message-rooms', {token: a.customer.token, body: {data: {attributes: {business_id: a.business.id}, relationships: {users: {data: [{id: a.employee.id}]}}}}});
    assert.strictEqual(ok.status, 201, ok.text);
    assert.strictEqual((await h.knex('message_rooms')).length, 1);
});

test('images: only the business team or the person themselves may add or remove', async () => {
    const {a, b} = w;
    await send('POST', b.owner, '/images', {business_id: a.business.id, image_url: 'https://evil.test/1.png'});
    await send('POST', a.customer, '/images', {business_id: a.business.id, image_url: 'https://evil.test/2.png'});
    await send('POST', b.owner, '/images', {user_id: a.employee.id, image_url: 'https://evil.test/3.png'});
    assert.strictEqual((await h.knex('images')).length, 0);
    await send('POST', a.manager, '/images', {business_id: a.business.id, image_url: 'https://ok.test/1.png'});
    const image = await h.knex('images').first();
    assert.ok(image);
    await h.api('DELETE', `/images/${image.id}`, {token: b.owner.token});
    assert.ok(await row('images', image.id));
});

test('device tokens: cannot be registered for, or taken from, someone else', async () => {
    const {a, b} = w;
    await send('POST', b.owner, '/device-tokens', {token: 'attacker-device', user_id: a.customer.id, business_id: a.business.id, platform: 'ios'});
    assert.strictEqual((await h.knex('device_tokens').where({user_id: a.customer.id})).length, 0);
    const [dt] = await h.knex('device_tokens').insert({token: 'victim-device', user_id: a.customer.id, business_id: a.business.id, platform: 'ios'}).returning('*');
    lacks(await send('POST', b.owner, '/device-tokens', {token: 'victim-device'}), `"user_id":${a.customer.id}`);
    await h.api('DELETE', `/device-tokens/${dt.id}`, {token: b.owner.token});
    assert.ok(await row('device_tokens', dt.id));
});

test('faqs: only the management team writes them', async () => {
    const {a, b} = w;
    await send('POST', a.customer, '/faqs', {business_id: a.business.id, question: 'q', answer: 'a'});
    await send('POST', b.owner, '/faqs', {business_id: a.business.id, question: 'q', answer: 'a'});
    assert.strictEqual((await h.knex('faqs')).length, 0);
    await send('POST', a.manager, '/faqs', {business_id: a.business.id, question: 'q', answer: 'a'});
    const faq = await h.knex('faqs').first();
    await send('PATCH', b.manager, `/faqs/${faq.id}`, {business_id: b.business.id, answer: 'tampered'});
    await send('PATCH', a.customer, `/faqs/${faq.id}`, {business_id: a.business.id, answer: 'tampered'});
    assert.strictEqual((await row('faqs', faq.id)).answer, 'a');
});

test('legal documents: another business cannot edit them', async () => {
    const {a, b} = w;
    const doc = await h.insert('legal_documents', {business_id: a.business.id, terms_of_service: 'T', privacy_policy: 'P', about_business: 'A'});
    await send('PATCH', b.manager, `/legal-documents/${doc.id}`, {business_id: b.business.id, terms_of_service: 'tampered'});
    await send('PATCH', a.customer, `/legal-documents/${doc.id}`, {business_id: a.business.id, terms_of_service: 'tampered'});
    await h.api('DELETE', `/legal-documents/${doc.id}`, {token: b.owner.token});
    const after = await row('legal_documents', doc.id);
    assert.deepStrictEqual([after.terms_of_service, after.business_id], ['T', a.business.id]);
});

test('employee schedules: scoped to their business', async () => {
    const {a, b, outsider} = w;
    const s = await h.insert('employee_schedules', {business_id: a.business.id, venue_id: a.venue.id, employee_id: a.employee.id, monday1_start: '09:00'});
    for (const actor of [outsider, b.owner]) {
        lacks(await get(actor, `/employee-schedules?business_id=${a.business.id}`), '09:00');
        lacks(await get(actor, `/employee-schedules?employee_id=${a.employee.id}`), '09:00');
        lacks(await get(actor, `/employee-schedules/${s.id}`), '09:00');
    }
    await send('PATCH', b.manager, `/employee-schedules/${s.id}`, {business_id: b.business.id, monday1_start: '10:00'});
    await send('PATCH', a.manager, `/employee-schedules/${s.id}`, {business_id: b.business.id});
    const after = await row('employee_schedules', s.id);
    assert.deepStrictEqual([after.monday1_start, after.business_id], ['09:00:00', a.business.id]);
    has(await get(a.manager, `/employee-schedules?business_id=${a.business.id}`), '09:00');
});

test('venues and services cannot be moved to another business', async () => {
    const {a, b} = w;
    await send('PATCH', a.manager, `/venues/${a.venue.id}`, {business_id: b.business.id});
    await send('PATCH', a.manager, `/services/${a.service.id}`, {business_id: b.business.id});
    assert.strictEqual((await row('venues', a.venue.id)).business_id, a.business.id);
    assert.strictEqual((await row('services', a.service.id)).business_id, a.business.id);
});

test('reviews: public list exposes no customer contact details and authorship cannot be forged', async () => {
    const {a, b} = w;
    await h.finishBooking(a.booking);
    await send('POST', a.customer, '/reviews', {business_id: a.business.id, venue_id: a.venue.id, service_id: a.service.id, booking_id: a.booking.id, employee_id: a.employee.id, customer_id: b.customer.id, rating: 5, comments: 'fine'});
    const review = await h.knex('reviews').first();
    assert.strictEqual(review && review.customer_id, a.customer.id);
    const res = await get(null, `/reviews?business_id=${a.business.id}&service_id=${a.service.id}`);
    has(res, 'fine');
    lacks(res, a.customer.email, a.customer.phone_number, a.employee.email);
    await send('PATCH', b.manager, `/reviews/${review.id}`, {business_id: b.business.id, comments: 'tampered'});
    assert.strictEqual((await row('reviews', review.id)).comments, 'fine');
});

test('notifications: cannot target users of another business', async () => {
    const {a, b} = w;
    const res = await send('POST', a.manager, '/notifications', {business_id: a.business.id, push_title: 't', push_message: 'm', email_subject: 's', email_body: 'b', is_email: true, user_ids: JSON.stringify([a.customer.id, b.customer.id])});
    assert.strictEqual(res.status, 201, res.text);
    await h.waitForDelivery(res.body.data.id);
    assert.deepStrictEqual((await h.knex('notification_users')).map((row) => row.user_id), [a.customer.id]);
});

test('reviews and images are only listed within a scope the caller names', async () => {
    const {a, b} = w;
    await h.insert('images', {business_id: b.business.id, image_url: 'https://img.test/b.png', uploader_id: b.owner.id});
    await h.insert('images', {user_id: b.customer.id, image_url: 'https://img.test/private.png', uploader_id: b.customer.id});
    await h.insert('images', {user_id: a.employee.id, image_url: 'https://img.test/portfolio.png', uploader_id: a.employee.id});
    await h.insert('reviews', {business_id: b.business.id, venue_id: b.venue.id, service_id: b.service.id, booking_id: b.booking.id,
        employee_id: b.employee.id, customer_id: b.customer.id, rating: 5, comments: 'b-review'});

    for (const url of ['/images', '/reviews']) {
        const res = await get(a.customer, url);
        assert.strictEqual(res.status, 400, `${url}: ${res.text}`);
    }
    // Where somebody goes, across all businesses, is not for others.
    lacks(await get(a.owner, `/reviews?customer_id=${b.customer.id}`), 'b-review');
    has(await get(b.customer, `/reviews?customer_id=${b.customer.id}`), 'b-review');
    has(await get(b.owner, `/reviews?customer_id=${b.customer.id}&business_id=${b.business.id}`), 'b-review');

    const own = await h.knex('images').where({user_id: b.customer.id}).first();
    for (const url of [`/images?user_id=${b.customer.id}`, `/images/${own.id}`]) {
        lacks(await get(a.owner, url), 'private.png');
        has(await get(b.customer, url), 'private.png');
        has(await get(b.employee, url), 'private.png');
    }
    has(await get(b.customer, `/images?user_id=${a.employee.id}`), 'portfolio.png');
    has(await get(null, `/images?business_id=${b.business.id}`), 'b.png');
});

test('reviews: management can not write one in the name of somebody outside the business', async () => {
    const {a, b} = w;
    await h.finishBooking(a.booking);
    const review = {business_id: a.business.id, venue_id: a.venue.id, service_id: a.service.id, booking_id: a.booking.id, employee_id: a.employee.id, rating: 5};
    const forged = await send('POST', a.manager, '/reviews', {...review, customer_id: b.customer.id});
    assert.strictEqual(forged.status, 403, forged.text);
    const written = await send('POST', a.manager, '/reviews', {...review, customer_id: a.customer.id});
    assert.strictEqual(written.status, 201, written.text);
});

test('leaving a business ends access to its conversations', async () => {
    const {a} = w;
    const id = a.business.id;
    const opened = await h.api('POST', '/message-rooms', {token: a.employee.token,
        body: {data: {attributes: {business_id: id}, relationships: {users: {data: [{id: a.customer.id}]}}}}});
    assert.strictEqual(opened.status, 201, opened.text);
    const room = opened.body.data.id;
    await send('POST', a.employee, '/device-tokens', {token: 'employee-phone', platform: 'ios', business_id: id});
    await send('POST', a.customer, '/messages', {business_id: id, room_id: room, message_body: 'before'});
    has(await get(a.employee, `/messages?business_id=${id}&room_id=${room}`), 'before');
    assert.strictEqual(h.called('push.sendPush').length, 1);

    assert.strictEqual((await h.api('DELETE', `/users/${a.employee.id}`, {token: a.owner.token, headers: {business_id: String(id)}})).status, 204);
    await send('POST', a.customer, '/messages', {business_id: id, room_id: room, message_body: 'after'});
    assert.strictEqual(h.called('push.sendPush').length, 1, 'their phone still receives messages');
    for (const url of [`/messages?business_id=${id}&room_id=${room}`, `/message-rooms?business_id=${id}`, `/message-rooms/${room}`]) {
        const res = await get(a.employee, url);
        assert.ok(res.status === 404 || res.body.data.length === 0, `${url}: ${res.text}`);
        lacks(res, 'before', 'after');
    }
    const sent = await send('POST', a.employee, '/messages', {business_id: id, room_id: room, message_body: 'still here'});
    assert.ok(sent.status >= 400, sent.text);
    // The customer keeps theirs.
    has(await get(a.customer, `/messages?business_id=${id}&room_id=${room}`), 'after');
});

test('notifications: a recipient is not told who else received it', async () => {
    const {a} = w;
    await send('POST', a.manager, '/notifications', {business_id: a.business.id, push_title: 'title', push_message: 'm', email_subject: 's', email_body: 'b', is_email: true, user_ids: [a.customer.id, a.employee.id]});
    const {id} = await h.knex('notifications').first();
    await h.waitForDelivery(id);
    for (const url of [`/notifications?business_id=${a.business.id}&received=true`, `/notifications/${id}`]) {
        const res = await get(a.customer, url);
        has(res, 'title');
        lacks(res, 'user_ids');
    }
    has(await get(a.manager, `/notifications/${id}`), 'user_ids');
});

test('users: a venue or service of another business does not filter the list', async () => {
    const {a, b} = w;
    // Somebody who works for both.
    await h.insert('user_businesses', {user_id: b.employee.id, business_id: a.business.id, is_employee: true, enabled: true});
    await h.insert('user_venues', {user_id: b.employee.id, business_id: b.business.id, venue_id: b.venue.id});
    await h.insert('user_services', {employee_id: b.employee.id, business_id: b.business.id, service_id: b.service.id});
    for (const filter of [`venue_id=${b.venue.id}`, `service_id=${b.service.id}`]) {
        const res = await get(a.owner, `/users?business_id=${a.business.id}&${filter}`);
        assert.deepStrictEqual(res.body.data, [], filter);
    }
});

test('images: somebody who left a business can not remove its pictures, or add to its people', async () => {
    const {a, b} = w;
    await send('POST', a.manager, '/images', {business_id: a.business.id, image_url: 'https://ok.test/1.png'});
    const image = await h.knex('images').first();
    await h.knex('user_businesses').where({user_id: a.manager.id}).del();
    assert.strictEqual((await h.api('DELETE', `/images/${image.id}`, {token: a.manager.token})).status, 403);

    // A photo that names no business shows everywhere the person works.
    await h.insert('user_businesses', {user_id: b.employee.id, business_id: a.business.id, is_employee: true, enabled: true});
    const res = await send('POST', a.owner, '/images', {user_id: b.employee.id, image_url: 'https://ok.test/2.png'});
    assert.strictEqual(res.status, 403, res.text);
    assert.strictEqual((await send('POST', a.owner, '/images', {user_id: b.employee.id, business_id: a.business.id, image_url: 'https://ok.test/3.png'})).status, 201);
});

test('users: reviews and images that come with a person are those of the business asked for', async () => {
    const {a, b} = w;
    await h.insert('user_businesses', {user_id: b.employee.id, business_id: a.business.id, is_employee: true, enabled: true});
    await h.insert('reviews', {business_id: b.business.id, venue_id: b.venue.id, service_id: b.service.id, booking_id: b.booking.id,
        employee_id: b.employee.id, customer_id: b.customer.id, rating: 5, comments: 'b-review'});
    await h.insert('images', {business_id: b.business.id, user_id: b.employee.id, image_url: 'https://img.test/b-work.png', uploader_id: b.owner.id});
    await h.insert('images', {user_id: b.employee.id, image_url: 'https://img.test/portfolio.png', uploader_id: b.employee.id});
    const include = 'include[]=reviews&include[]=images';
    const inA = await get(a.owner, `/users?business_id=${a.business.id}&is_employee=true&${include}`);
    has(inA, 'portfolio.png');
    lacks(inA, 'b-review', 'b-work.png');
    has(await get(b.owner, `/users?business_id=${b.business.id}&is_employee=true&${include}`), 'b-review', 'b-work.png', 'portfolio.png');
});
