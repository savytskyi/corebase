'use strict';
// How requests fail: the right status, the common {status, error, errors} body, nothing
// internal in it, and nothing written.
const {test, before, after, beforeEach} = require('node:test');
const assert = require('node:assert');
const h = require('../security/harness');

before(h.start);
after(h.stop);

let w, a, b, token;
beforeEach(async () => {
    w = await h.seed();
    ({a, b} = w);
    token = a.owner.token;
});

const LEAKS = /insert into|update "|select |syntax|constraint|violates|relation "|column|varchar|integer:|\bat .*\.js|node_modules|\/Users\/|undefined|null|NaN|Cannot read|is not a function/i;

function assertRefused(res, status, label = '') {
    assert.strictEqual(res.status, status, `${label} ${res.text}`);
    assert.deepStrictEqual(Object.keys(res.body).sort(), ['error', 'errors', 'status'], label);
    assert.strictEqual(res.body.status, 'error');
    assert.ok(res.body.errors.length > 0 && res.body.errors.every((e) => typeof e === 'string' && e.length > 0), res.text);
    assert.strictEqual(res.body.error, res.body.errors.join('. '));
    assert.doesNotMatch(res.text, LEAKS, label);
}

// The content of the whole database, apart from what signing in and rate limits touch.
async function contents() {
    const {rows} = await h.knex.raw("select tablename from pg_tables where schemaname = 'public' and tablename not like 'knex%' order by 1");
    const result = {};
    for (const {tablename} of rows) {
        const {rows: [row]} = await h.knex.raw('select md5(coalesce(string_agg(t::text, chr(10) order by t::text), \'\')) as sum from ?? t', [tablename]);
        result[tablename] = row.sum;
    }
    return result;
}

const attrs = (attributes, relationships) => ({data: {attributes, ...(relationships ? {relationships} : {})}});
const without = (object, ...names) => Object.fromEntries(Object.entries(object).filter(([name]) => !names.includes(name)));
const TOO_LONG = 'x'.repeat(256);
const HUGE = 99999999999;
// Noon in a week, while somebody works (see openAllDay).
const soon = () => `${new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString().slice(0, 10)}T12:00:00.000Z`;

async function openAllDay() {
    const hours = Object.fromEntries(['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday']
        .flatMap((day) => [[`${day}1_start`, '09:00'], [`${day}1_end`, '17:00']]));
    await h.insert('employee_schedules', {business_id: a.business.id, venue_id: a.venue.id, employee_id: a.employee.id, ...hours});
    const links = {business_id: a.business.id, service_id: a.service.id};
    await h.insert('service_venues', {...links, venue_id: a.venue.id});
    await h.insert('user_services', {...links, employee_id: a.employee.id});
    await h.insert('user_venues', {business_id: a.business.id, user_id: a.employee.id, venue_id: a.venue.id});
}

// A valid body for each endpoint that creates something.
const valid = () => ({
    '/faqs': {business_id: a.business.id, question: 'Q', answer: 'A'},
    '/venues': {business_id: a.business.id, display_name: 'V', country: 'US', city: 'C', zip: '1', address1: 'x'},
    '/services': {business_id: a.business.id, display_name: 'S', description: 'd', price_in_cents: 100, duration_in_minutes: 30},
    '/employee-schedules': {business_id: a.business.id, venue_id: a.venue.id, employee_id: a.employee.id, monday1_start: '09:00', monday1_end: '12:00'},
    '/images': {business_id: a.business.id, image_url: 'https://img.test/1.png'},
    '/reviews': {business_id: a.business.id, venue_id: a.venue.id, service_id: a.service.id, booking_id: a.booking.id, employee_id: a.employee.id, rating: 5},
    '/transactions': {business_id: a.business.id, booking_id: a.booking.id, payment_method_type: 'cash'},
    '/device-tokens': {business_id: a.business.id, token: 'device', platform: 'ios'},
    '/notifications': {business_id: a.business.id, user_ids: JSON.stringify([a.customer.id]), push_title: 't', push_message: 'm', email_subject: 's', email_body: 'b', is_email: true},
    '/businesses': {display_name: 'Shop', country: 'US', city: 'C', zip: '1', address1: 'x', registration_type: 'company', company_legal_name: 'Shop'},
    '/booking-items': {booking_id: a.booking.id, service_id: a.service.id, employee_id: a.employee.id, start_at: soon()},
    '/payment-methods': {business_id: a.business.id, stripe_payment_method_id: 'pm_1', payment_method_type: 'card'},
    '/payout-methods': {business_id: a.business.id, stripe_payout_method_token: 'btok_1', account_holder_name: 'x', account_holder_type: 'company', country: 'US', currency: 'usd', payment_method_type: 'bank_account'},
    '/users': {temp_business_id: a.business.id, email: 'new@synthetic.test', full_name: 'New', is_employee: true},
});

// Values that used to reach the database, or were stored as nonsense.
const invalid = {
    '/faqs': [{question: TOO_LONG}, {question: null}, {answer: {a: 1}}, {business_id: 'abc'}, {business_id: HUGE}, {business_id: -1}, {answer: 'nul\u0000'}],
    '/venues': [{display_name: '  '}, {city: null}, {zip: 12}, {latitude: 91}, {longitude: 'east'}, {timezone_name: 'Mars/Base'}, {is_online: 'maybe'}, {monday1_start: '25:00'}, {email: TOO_LONG}],
    '/services': [{display_name: ''}, {price_in_cents: -1}, {price_in_cents: 1.5}, {price_in_cents: 'free'}, {price_in_cents: HUGE}, {duration_in_minutes: 0}, {duration_in_minutes: 5000}, {description: null}],
    '/employee-schedules': [{employee_id: null}, {venue_id: 'x'}, {monday1_start: 'noon'}, {monday1_end: 900}],
    '/images': [{image_url: null}, {image_url: 'javascript:alert(1)'}, {image_url: TOO_LONG}],
    '/reviews': [{rating: 0}, {rating: 6}, {rating: 4.5}, {rating: 'good'}, {comments: TOO_LONG}, {venue_id: 'invalid'}, {booking_id: null}, {employee_id: HUGE}],
    '/transactions': [{payment_method_type: 'gold'}, {payment_method_type: null}, {booking_id: null}, {booking_id: [1]}],
    '/device-tokens': [{token: null}, {token: 5}, {platform: 'windows'}],
    '/notifications': [{user_ids: '[]'}, {user_ids: 'nobody'}, {user_ids: '["x"]'}, {push_title: TOO_LONG}, {email_body: null}, {is_push: 'yes'}],
    '/businesses': [{display_name: null}, {registration_type: 'club'}, {country: null}, {currency_code: 'dollars'}, {android_package_name: 'bad;x'}, {is_cash_payments_available: 1}],
    '/booking-items': [{start_at: 'tomorrow'}, {start_at: null}, {service_id: 'x'}, {duration_in_minutes: -5}, {duration_in_minutes: 99999}],
    '/payment-methods': [{stripe_payment_method_id: null}, {stripe_payment_method_id: {}}, {payment_method_type: 'gold'}],
    '/payout-methods': [{stripe_payout_method_token: ''}, {account_holder_type: 'club'}, {country: null}],
    '/users': [{email: null}, {email: ['x']}, {email: 'not-an-address'}, {full_name: TOO_LONG}, {gender: 9}, {birthdate: '2020-02-31'}, {is_employee: 'true'}, {phone_number: '12'}, {temp_business_id: 'x'}],
};

for (const url of Object.keys(invalid)) {
    test(`POST ${url} refuses invalid values and writes nothing`, async () => {
        const untouched = await contents();
        for (const change of invalid[url]) {
            const res = await h.api('POST', url, {token, body: attrs({...valid()[url], ...change})});
            assertRefused(res, 400, `${url} ${JSON.stringify(change).slice(0, 80)}`);
        }
        for (const body of [undefined, {}, [], {data: null}, {data: {attributes: null}}, {data: {attributes: 'x'}}]) {
            assertRefused(await h.api('POST', url, {token, body}), 400, `${url} ${JSON.stringify(body)}`);
        }
        assert.deepStrictEqual(await contents(), untouched);
    });

    test(`POST ${url} needs a session`, async () => {
        const untouched = await contents();
        assertRefused(await h.api('POST', url, {body: attrs(valid()[url])}), 401, url);
        assertRefused(await h.api('POST', url, {token: 'nope', body: attrs(valid()[url])}), 401, url);
        assert.deepStrictEqual(await contents(), untouched);
    });

    if (url === '/businesses') continue; // anybody may open one
    test(`POST ${url} is refused to people of another business`, async () => {
        const untouched = await contents();
        assertRefused(await h.api('POST', url, {token: b.owner.token, body: attrs(valid()[url])}), 403, url);
        assert.deepStrictEqual(await contents(), untouched);
    });
}

test('the valid bodies these tests start from are accepted', async () => {
    await openAllDay();
    await h.finishBooking(a.booking);
    for (const url of Object.keys(without(valid(), '/payment-methods', '/payout-methods'))) {
        // The price of a paid booking does not change, so nothing can be added to one.
        if (url === '/booking-items') await h.knex('transactions').where({payment_method_type: 'cash'}).del();
        const res = await h.api('POST', url, {token, body: attrs(valid()[url])});
        assert.ok([200, 201].includes(res.status), `${url} ${res.status} ${res.text}`);
    }
});

// [url, attributes of a change, its invalid values]
const updates = async () => {
    const faq = await h.insert('faqs', {business_id: a.business.id, question: 'Q', answer: 'A'});
    const review = await h.insert('reviews', {business_id: a.business.id, venue_id: a.venue.id, service_id: a.service.id,
        employee_id: a.employee.id, booking_id: a.booking.id, customer_id: a.customer.id, rating: 5});
    const schedule = await h.insert('employee_schedules', {business_id: a.business.id, venue_id: a.venue.id, employee_id: a.employee.id});
    const legal = await h.insert('legal_documents', {business_id: a.business.id, terms_of_service: 'T', privacy_policy: 'P', about_business: 'B'});
    return [
        [`/faqs/${faq.id}`, [{question: null}, {answer: 5}]],
        [`/venues/${a.venue.id}`, [{display_name: null}, {city: TOO_LONG}, {latitude: 'x'}]],
        [`/services/${a.service.id}`, [{price_in_cents: 'x'}, {duration_in_minutes: -1}, {display_name: ' '}]],
        [`/reviews/${review.id}`, [{rating: 9}, {rating: null}, {comments: TOO_LONG}]],
        [`/employee-schedules/${schedule.id}`, [{sunday3_end: 'late'}]],
        [`/legal-documents/${legal.id}`, [{terms_of_service: {}}]],
        [`/businesses/${a.business.id}`, [{display_name: null}, {url_handle: 'a b'}, {country: null}, {currency_code: 'x'}]],
        [`/bookings/${a.booking.id}`, [{state: 'done'}, {start_at: 'x'}, {amount_in_cents: -5}, {comments: TOO_LONG}, {payment_method_type: 'gold'}]],
        [`/booking-items/${a.bookingItem.id}`, [{start_at: 'x'}, {duration_in_minutes: 'long'}, {employee_id: 'me'}]],
    ];
};

test('updates refuse invalid values, strangers and visitors, and write nothing', async () => {
    const list = await updates();
    const untouched = await contents();
    for (const [url, changes] of list) {
        for (const change of changes) {
            assertRefused(await h.api('PATCH', url, {token, body: attrs(change)}), 400, `${url} ${JSON.stringify(change).slice(0, 80)}`);
        }
        assertRefused(await h.api('PATCH', url, {token, body: {}}), 400, url);
        assertRefused(await h.api('PATCH', url, {body: attrs({})}), 401, url);
        assertRefused(await h.api('PATCH', url, {token: b.owner.token, body: attrs({})}), 403, url);
    }
    assert.deepStrictEqual(await contents(), untouched);
});

test('missing records and impossible ids are 404', async () => {
    const untouched = await contents();
    const resources = ['faqs', 'venues', 'services', 'reviews', 'employee-schedules', 'legal-documents', 'businesses', 'bookings', 'booking-items'];
    for (const id of ['999999', '99999999999999', 'abc', '1;drop', '-1', '1.5']) {
        for (const resource of resources) {
            const url = `/${resource}/${encodeURIComponent(id)}`;
            assertRefused(await h.api('GET', url, {token}), 404, `GET ${url}`);
            assertRefused(await h.api('PATCH', url, {token, body: attrs({})}), 404, `PATCH ${url}`);
        }
        for (const resource of [...resources.filter((r) => r !== 'businesses'), 'images', 'device-tokens',
            'notifications', 'messages', 'message-rooms', 'payment-methods', 'payout-methods']) {
            const url = `/${resource}/${encodeURIComponent(id)}`;
            assertRefused(await h.api('DELETE', url, {token}), 404, `DELETE ${url}`);
        }
    }
    for (const [url, change] of [['/reviews', {booking_id: 999999}], ['/transactions', {booking_id: 999999}], ['/booking-items', {booking_id: 999999}]]) {
        assertRefused(await h.api('POST', url, {token, body: attrs({...valid()[url], ...change})}), 404, url);
    }
    assert.deepStrictEqual(await contents(), untouched);
});

test('ids in query strings are checked before they reach the database', async () => {
    for (const url of ['/venues?business_id=x', '/services?business_id=1%27', `/bookings?business_id=${a.business.id}&venue_id=x`,
        '/bookings?business_id=99999999999', '/reviews?business_id=x', '/faqs?business_id=x', '/faqs', '/transactions', '/messages',
        '/message-rooms?business_id=a&business_id=b', '/notifications', `/users?business_id=x`, '/booking-items',
        `/users?business_id=${a.business.id}&user_filter[bookings][condition]=>&user_filter[bookings][value]=many`,
        `/bookings/get/available?business_id=${a.business.id}&venue_id=${a.venue.id}&start_date=x&end_date=y`]) {
        assertRefused(await h.api('GET', url, {token}), 400, url);
    }
});

test('server-managed and unknown attributes are ignored', async () => {
    const extra = {id: 500, deleted_at: '2020-01-01', created_at: '2020-01-01', user_id: b.owner.id, stripe_account_id: 'acct_evil', nonsense: 'x'};
    const service = await h.api('POST', '/services', {token, body: attrs({...valid()['/services'], ...extra})});
    assert.strictEqual(service.status, 201, service.text);
    const row = await h.knex('services').where({display_name: 'S', business_id: a.business.id}).first();
    assert.notStrictEqual(row.id, 500);
    assert.strictEqual(row.deleted_at, null);
    assert.ok(row.created_at.getFullYear() > 2020);

    const venue = await h.api('PATCH', `/venues/${a.venue.id}`, {token, body: attrs({city: 'Moved', business_id: b.business.id, ...extra})});
    assert.strictEqual(venue.status, 200, venue.text);
    const moved = await h.knex('venues').where({id: a.venue.id}).first();
    assert.deepStrictEqual([moved.city, moved.business_id, moved.deleted_at], ['Moved', a.business.id, null]);

    assert.strictEqual((await h.api('PATCH', `/businesses/${a.business.id}`, {token, body: attrs({city: 'New', ...extra})})).status, 200);
    const business = await h.knex('businesses').where({id: a.business.id}).first();
    assert.deepStrictEqual([business.city, business.user_id, business.stripe_account_id],
        ['New', a.owner.id, a.business.stripe_account_id]);
});

const booking = (change = {}, item = {}) => ({data: {
    attributes: {business_id: a.business.id, venue_id: a.venue.id, payment_method_type: 'cash', ...change},
    booking_items: [{data: {attributes: {service_id: a.service.id, employee_id: a.employee.id, start_at: soon(), ...item}}}],
}});

test('bookings refuse invalid input and write nothing', async () => {
    const untouched = await contents();
    const cases = [booking({venue_id: null}), booking({payment_method_type: 'gold'}), booking({state: 99}), booking({comments: TOO_LONG}),
        booking({amount_in_cents: 'x'}), booking({}, {start_at: 'x'}), booking({}, {start_at: null}), booking({}, {service_id: null}),
        booking({}, {duration_in_minutes: 1e9}), {data: {attributes: booking().data.attributes}},
        {data: {...booking().data, booking_items: []}}, {data: {...booking().data, booking_items: [{}]}}, {data: {...booking().data, booking_items: 'x'}}];
    for (const [index, body] of cases.entries()) {
        assertRefused(await h.api('POST', '/bookings', {token, body}), 400, `booking case ${index}`);
    }
    assertRefused(await h.api('POST', '/bookings', {body: booking()}), 401);
    assertRefused(await h.api('POST', '/bookings', {token: b.customer.token, body: booking()}), 403);
    assert.deepStrictEqual(await contents(), untouched);
});

test('everybody may list their own bookings, and nobody somebody else\'s', async () => {
    const mine = await h.api('GET', `/bookings?business_id=${a.business.id}&customer_id=${w.outsider.id}`, {token: w.outsider.token});
    assert.deepStrictEqual([mine.status, mine.body.data], [200, []]);
    assertRefused(await h.api('GET', `/bookings?business_id=${a.business.id}&customer_id=${a.customer.id}`, {token: w.outsider.token}), 403);
});

test('chat refuses invalid input', async () => {
    const untouched = await contents();
    const room = (attributes, users) => ({data: {attributes, relationships: {users: {data: users}}}});
    const B = a.business.id;
    for (const body of [room({business_id: B}, []), room({business_id: B}, [{id: 'x'}]), room({business_id: 'x'}, [{id: a.customer.id}]),
        room({business_id: B, title: TOO_LONG}, [{id: a.customer.id}]), attrs({business_id: B})]) {
        assertRefused(await h.api('POST', '/message-rooms', {token, body}), 400);
    }
    assertRefused(await h.api('POST', '/message-rooms', {token, body: room({business_id: B}, [{id: b.customer.id}])}), 403);
    for (const change of [{message_body: null}, {message_body: ''}, {message_body: 7}, {room_id: 'x'}]) {
        assertRefused(await h.api('POST', '/messages', {token, body: attrs({business_id: B, room_id: 1, message_body: 'x', ...change})}), 400);
    }
    assertRefused(await h.api('POST', '/messages', {token, body: attrs({business_id: B, room_id: 999, message_body: 'x'})}), 404);
    assert.deepStrictEqual(await contents(), untouched);
});

test('sign-in routes refuse malformed bodies without creating accounts', async () => {
    const untouched = await contents();
    const cases = {
        '/users/login': [{}, {username: {}, password: 'x'}, {username: 'x', password: ['y']}],
        '/users/signup': [{}, attrs({email: 5, password: 'secret-123', full_name: 'Name'}), attrs({email: 'q@synthetic.test', password: 'secret-123', full_name: TOO_LONG})],
        '/users/invite/login': [{}, {email: 'x', password: 'x', invite_code: null, business_id: 1}],
        '/users/invite/signup': [{}, {email: 'x', password: 'x', invite_code: 'x', business_id: 'x'}],
        '/users/phone-login': [{}, {phone_number: 14155550123}, {phone_number: 'x'}],
        '/users/phone-verification': [{}, {phone_number: '+14155550123'}, {phone_number: '+14155550123', verification_code: {}}],
        '/users/email-login': [{}, {email: null}, {email: 'x'}, {email: 'q@synthetic.test', business_id: 'x'}],
        '/users/email-confirmation': [{}, {email: 'q@synthetic.test'}, {email: 'q@synthetic.test', one_time_password: ['x']}],
        '/users/google-login': [{google_auth_headers: 'x'}],
        '/apple': [{}, {code: 'x'}, {code: ['x'], id_token: 'y'}],
    };
    for (const [url, bodies] of Object.entries(cases)) {
        for (const body of bodies) assertRefused(await h.api('POST', url, {body}), 400, `${url} ${JSON.stringify(body).slice(0, 90)}`);
    }
    assert.deepStrictEqual(await contents(), untouched);
});

test('an unknown business is refused before an emailed code is used up', async () => {
    await h.api('POST', '/users/email-login', {body: {email: a.customer.email}});
    const {one_time_email_password: code} = await h.knex('users').where({id: a.customer.id}).first();
    const confirm = (business_id) => h.api('POST', '/users/email-confirmation', {body: {email: a.customer.email, one_time_password: code, business_id}});
    const untouched = await contents();
    assertRefused(await confirm(999999), 404);
    assert.deepStrictEqual(await contents(), untouched);
    assert.strictEqual((await confirm(a.business.id)).status, 200);
});

test('conflicts are 409', async () => {
    assertRefused(await h.api('PATCH', `/businesses/${a.business.id}`, {token, body: attrs({url_handle: (await h.knex('businesses').where({id: b.business.id}).first()).url_handle})}), 409);
    assertRefused(await h.api('POST', '/users', {token, body: attrs({...valid()['/users'], email: a.employee.email})}), 409);
    await openAllDay();
    const taken = booking();
    assert.strictEqual((await h.api('POST', '/bookings', {token, body: taken})).status, 201);
    assertRefused(await h.api('POST', '/bookings', {token, body: taken}), 409);
});

test('an account can be closed without naming a business, but not somebody else\'s', async () => {
    assertRefused(await h.api('DELETE', `/users/${a.employee.id}`, {token}), 400);
    assertRefused(await h.api('DELETE', `/users/${a.owner.id}`, {token}), 409);
    assert.strictEqual((await h.api('DELETE', `/users/${a.customer.id}`, {token: a.customer.token, body: {data: {attributes: {}}}})).status, 204);
    assert.ok((await h.knex('users').where({id: a.customer.id}).first()).deleted_at);
});

test('unexpected failures answer 500 without details', async () => {
    const generic = {status: 'error', error: 'Internal server error', errors: ['Internal server error']};
    await h.knex.raw('alter table faqs rename to faqs_away');
    try {
        for (const res of [await h.api('GET', `/faqs?business_id=${a.business.id}`, {token}),
            await h.api('POST', '/faqs', {token, body: attrs(valid()['/faqs'])})]) {
            assert.strictEqual(res.status, 500);
            assert.deepStrictEqual(res.body, generic);
        }
    } finally {
        await h.knex.raw('alter table faqs_away rename to faqs');
    }
    h.on('fetch', () => { throw new Error('secret-host:5432 refused'); });
    process.env.GOOGLE_CLIENT_IDS = 'client';
    const res = await h.api('POST', '/users/google-login', {body: {google_auth_headers: {Authorization: 'Bearer x'}}});
    delete process.env.GOOGLE_CLIENT_IDS;
    assert.deepStrictEqual([res.status, res.body], [500, generic]);
});

test('failures of the payment provider are told apart, without its internal messages', async () => {
    await h.knex('businesses').where({id: a.business.id}).update({stripe_account_id: 'acct_1'});
    const failing = (type, message) => h.on('stripe.paymentMethods.retrieve', () =>
        Promise.reject(Object.assign(new Error(message), {type})));
    const add = () => h.api('POST', '/payment-methods', {token: a.customer.token, body: attrs(valid()['/payment-methods'])});
    for (const [type, status, shown] of [['StripeCardError', 400, true], ['StripeInvalidRequestError', 400, false],
        ['StripeConnectionError', 503, false], ['StripeAuthenticationError', 500, false]]) {
        failing(type, 'Message from Stripe about acct_1');
        const res = await add();
        assertRefused(res, status, type);
        assert.strictEqual(res.text.includes('Message from Stripe'), shown, type);
    }
});

test('unknown routes, methods and unreadable bodies share the error body', async () => {
    assertRefused(await h.api('GET', '/nope'), 404);
    assertRefused(await h.api('PUT', '/transactions/1', {token, body: {}}), 405);
    assertRefused(await h.api('POST', '/users/login', {body: {username: 'x'.repeat(3e6), password: 'x'}}), 413);
});

test('a notification can go to hundreds of people', async () => {
    const people = await h.knex('users').insert(Array.from({length: 300}, (_, i) => ({full_name: `P${i}`, email: `p${i}@synthetic.test`}))).returning('id');
    await h.knex('user_businesses').insert(people.map(({id}) => ({user_id: id, business_id: a.business.id, is_customer: true})));
    const res = await h.api('POST', '/notifications', {token, body: attrs({...valid()['/notifications'], user_ids: people.map(({id}) => id)})});
    assert.strictEqual(res.status, 201, res.text);
    await h.waitForDelivery(res.body.data.id);
    assert.strictEqual((await h.knex('notification_users').where({notification_id: res.body.data.id})).length, 300);
});
