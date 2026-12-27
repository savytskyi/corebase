'use strict';
// Contract snapshot: what each endpoint answers, per role, and what it leaves in the
// database. It describes the intended behaviour: errors have the right status and the common
// {status, error, errors} body. A refactoring must not change any of it. After an intended change, review
// the diff and regenerate with: UPDATE_SNAPSHOT=1 yarn test:security tests/contract
const {test, before, after} = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const h = require('../security/harness');
const {CODE, fakePhone} = require('../fake_phone');

const SNAPSHOT = path.join(__dirname, 'api.snapshot.json');
const recorded = {};

before(h.start);
after(h.stop);

// Removes what differs from run to run.
function stable(value, key) {
    // Lists of records carry no promised order (the queries have no ORDER BY).
    if (Array.isArray(value)) {
        const items = value.map((v) => stable(v));
        return items.every((v) => v && v.id !== undefined)
            ? items.sort((a, b) => `${a.type}:${a.id}`.localeCompare(`${b.type}:${b.id}`, 'en', {numeric: true}))
            : items;
    }
    if (value && typeof value === 'object') {
        return Object.fromEntries(Object.keys(value).sort().map((k) => [k, stable(value[k], k)]));
    }
    if (typeof value !== 'string') {
        return key === 'valid_until' ? '<time>' : value;
    }
    if (key === 'phone_number' && value.startsWith('+1555')) return '<phone>';
    if (['access_token', 'token', 'password', 'invite_code', 'one_time_email_password'].includes(key)) return '<secret>';
    return value
        .replace(/\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z/g, '<time>')
        .replace(/(January|February|March|April|May|June|July|August|September|October|November|December) \d\d, \d{4}/g, '<date>')
        .replace(/deleted_\+1555\d+/g, 'deleted_<phone>')
        .replace(/127\.0\.0\.1:\d+/g, '127.0.0.1');
}

async function call(name, method, url, options = {}) {
    const res = await h.api(method, url, options);
    assert.ok(!(name in recorded), `duplicate case ${name}`);
    const body = res.body === null ? res.text.slice(0, 80) : res.body;
    recorded[name] = stable({status: res.status, body});
    return res;
}

// Notifications are sent after the response.
async function delivered(id) {
    while (await h.knex('notification_users').where({notification_id: id, is_sent: false, is_failed: false}).first()) {
        await new Promise((resolve) => setTimeout(resolve, 20));
    }
}

async function rows(name, table, columns) {
    const found = await h.knex(table).select(columns).orderBy(columns);
    recorded[name] = stable(found);
}

async function world() {
    const w = await h.seed();
    const {a, b} = w;
    for (const x of [a, b]) {
        const businessId = x.business.id;
        await h.knex('user_venues').insert([x.employee, x.manager].map((u) => ({user_id: u.id, venue_id: x.venue.id, business_id: businessId})));
        await h.knex('user_services').insert({employee_id: x.employee.id, service_id: x.service.id, business_id: businessId});
        await h.knex('service_venues').insert({service_id: x.service.id, venue_id: x.venue.id, business_id: businessId});
        await h.insert('employee_schedules', {business_id: businessId, venue_id: x.venue.id, employee_id: x.employee.id, monday1_start: '09:00', monday1_end: '17:00'});
        x.faq = await h.insert('faqs', {business_id: businessId, question: 'Q', answer: 'A'});
        x.legal = await h.insert('legal_documents', {business_id: businessId, terms_of_service: 'T', privacy_policy: 'P', about_business: 'B'});
        x.review = await h.insert('reviews', {business_id: businessId, venue_id: x.venue.id, service_id: x.service.id, employee_id: x.employee.id, booking_id: x.booking.id, customer_id: x.customer.id, rating: 5, comments: 'Good'});
        x.image = await h.insert('images', {business_id: businessId, image_url: 'http://img.test/1.png', uploader_id: x.owner.id});
    }
    return w;
}

test('reads', async () => {
    const {a, b, outsider} = await world();
    const actors = {anon: {}, owner: a.owner, admin: a.admin, manager: a.manager, employee: a.employee,
        customer: a.customer, outsider, other: b.owner};
    const B = a.business.id;
    const urls = [
        `/users?business_id=${B}`, `/users?business_id=${B}&is_employee=true`, `/users?business_id=${B}&is_manager=true`,
        `/users?business_id=${B}&is_customer=true`, `/users?business_id=${B}&is_employee=false`,
        `/users?venue_id=${a.venue.id}&is_employee=true`, `/users?business_id=${B}&venue_id=${a.venue.id}&is_admin=false`,
        `/users?business_id=${B}&service_id=${a.service.id}&is_employee=true`,
        `/users?business_id=${B}&is_employee=true&include[]=venues&include[]=services&include[]=reviews&include[]=images`,
        `/users?business_id=${B}&user_filter[bookings][condition]=>&user_filter[bookings][value]=0`,
        `/users?business_id=${B}&user_filter[spendings][condition]=<&user_filter[spendings][value]=1000`,
        `/users?business_id=${B}&user_filter[first_visit][condition]=<&user_filter[first_visit][value]=30`,
        `/users?business_id=${B}&user_filter[last_visit][condition]=>&user_filter[last_visit][value]=x`,
        `/users?id=me&business_id=${B}`, `/users/me`, `/users/${a.employee.id}`, `/users/${a.customer.id}`,
        `/users/${a.employee.id}?include=services`, `/users/999999`,
        `/businesses`, `/businesses?url_handle=biz-a`, `/businesses/${B}`,
        `/businesses/${B}?include[]=managers&include[]=employees&include[]=venues`, `/businesses/${B}/main-details`,
        `/venues?business_id=${B}`, `/venues/${a.venue.id}?include[]=managers&include[]=employees&include[]=services`, `/venues/999999`,
        `/services?business_id=${B}`, `/services?business_id=${B}&venue_id=${a.venue.id}&include[]=employees&include[]=venues`,
        `/services/${a.service.id}?include[]=employees&include[]=venues`, `/services/999999`,
        `/bookings?business_id=${B}`, `/bookings?business_id=${B}&employee_id=${a.employee.id}`, `/bookings/${a.booking.id}`, `/bookings/999999`,
        `/booking-items?booking_id=${a.booking.id}`, `/booking-items/${a.bookingItem.id}`,
        `/transactions?business_id=${B}`, `/transactions/${a.transaction.id}`,
        `/payment-methods?business_id=${B}`, `/payment-methods/${a.paymentMethod.id}`,
        `/payout-methods?business_id=${B}`, `/payout-methods/999999`,
        `/reviews?business_id=${B}`, `/reviews?business_id=${B}&employee_id=${a.employee.id}`, `/reviews/${a.review.id}`,
        `/images?business_id=${B}`, `/images/${a.image.id}`, `/faqs?business_id=${B}`, `/faqs/${a.faq.id}`,
        `/legal-documents?business_id=${B}`, `/legal-documents`, `/legal-documents/${a.legal.id}`,
        `/legal-documents/${B}/privacy-policy/${a.legal.id}`, `/legal-documents/${B}/nope/${a.legal.id}`,
        `/employee-schedules?business_id=${B}`, `/employee-schedules?employee_id=${a.employee.id}`,
        `/notifications?business_id=${B}&created=true`, `/notifications?business_id=${B}&received=true`, `/notifications/999999`,
        `/message-rooms?business_id=${B}`, `/message-rooms/999999`, `/messages?business_id=${B}&room_id=999999`,
        `/`, `/nope`,
    ];
    for (const url of urls) {
        for (const [role, actor] of Object.entries(actors)) {
            await call(`${role} GET ${url}`, 'GET', url, {token: actor.token, headers: role === 'anon' ? {business_id: String(B)} : {}});
        }
    }
    await call('bad token', 'GET', `/users?business_id=${B}`, {token: 'nope'});
    await call('anon user without business', 'GET', `/users/${a.employee.id}`);
});

test('accounts, invites and staff links', async () => {
    const {a, b, outsider} = await world();
    const B = a.business.id;
    const attrs = (attributes, extra = {}) => ({data: {attributes, ...extra}});
    const signup = {full_name: 'New Owner', email: 'new@synthetic.test', phone_number: '+14155550123', password: 'secret-123'};
    await call('signup', 'POST', '/users/signup', {body: attrs(signup)});
    await call('signup existing', 'POST', '/users/signup', {body: attrs(signup)});
    for (const [key, value] of [['email', 'x'], ['phone_number', '+1'], ['password', '1'], ['full_name', 'a']]) {
        await call(`signup bad ${key}`, 'POST', '/users/signup', {body: attrs({...signup, email: 'z@synthetic.test', [key]: value})});
    }
    await call('signup no body', 'POST', '/users/signup', {body: {}});

    const invite = (name, attributes, token = a.owner.token) =>
        call(name, 'POST', '/users', {token, body: attrs({temp_business_id: B, ...attributes})});
    await invite('invite employee', {full_name: 'Invited Emp', email: 'emp@synthetic.test', is_employee: true});
    await invite('invite employee again', {full_name: 'Invited Emp', email: 'emp@synthetic.test', is_employee: true});
    await invite('invite manager', {full_name: 'Invited Mgr', email: 'mgr@synthetic.test', is_manager: true});
    await invite('add customer', {full_name: 'Walk In', email: 'walk@synthetic.test', is_customer: true});
    await invite('invite existing account', {email: 'b_employee@synthetic.test', is_employee: true});
    await invite('add existing account as customer', {email: 'outsider@synthetic.test', is_customer: true});
    await invite('invite member', {email: 'a_employee@synthetic.test', is_employee: true});
    await invite('invite bad email', {email: 'x', is_employee: true});
    await invite('invite without business', {temp_business_id: null, email: 'q@synthetic.test'});
    await invite('manager invites admin', {email: 'q@synthetic.test', is_admin: true}, a.manager.token);
    await invite('employee invites', {email: 'q@synthetic.test', is_employee: true}, a.employee.token);

    await rows('invites after inviting', 'invites', ['user_id', 'business_id', 'is_employee', 'is_manager', 'is_customer', 'invite_accepted']);
    await rows('venue links after inviting', 'user_venues', ['user_id', 'venue_id', 'business_id']);
    await rows('service links after inviting', 'user_services', ['employee_id', 'service_id', 'business_id']);
    await call('staff list with invitations', 'GET', `/users?business_id=${B}`, {token: a.owner.token});

    const inviteOf = async (email) => h.knex('invites').join('users', 'users.id', 'invites.user_id')
        .where({'users.email': email}).first('invites.invite_code', 'users.id as user_id');
    const emp = await inviteOf('emp@synthetic.test');
    const signupBody = {business_id: B, invite_code: emp.invite_code, email: 'emp@synthetic.test',
        password: 'secret-123', full_name: 'Accepted Emp', phone_number: '+14155550124'};
    await call('invite signup wrong code', 'POST', '/users/invite/signup', {body: {...signupBody, invite_code: 'x'}});
    await call('invite signup without password', 'POST', '/users/invite/signup', {body: {...signupBody, password: undefined}});
    await call('invite signup unknown email', 'POST', '/users/invite/signup', {body: {...signupBody, email: 'none@synthetic.test'}});
    await call('invite signup', 'POST', '/users/invite/signup', {body: signupBody});

    const other = await inviteOf('b_employee@synthetic.test');
    const loginBody = {business_id: B, invite_code: other.invite_code, email: 'b_employee@synthetic.test', password: h.PASSWORD};
    await call('invite login wrong password', 'POST', '/users/invite/login', {body: {...loginBody, password: 'no'}});
    await call('invite login wrong code', 'POST', '/users/invite/login', {body: {...loginBody, invite_code: 'x'}});
    await call('invite login', 'POST', '/users/invite/login', {body: loginBody});
    await rows('members after accepting', 'user_businesses', ['user_id', 'business_id', 'is_owner', 'is_admin', 'is_manager', 'is_employee', 'is_customer']);

    const login = await call('login', 'POST', '/users/login', {body: {username: 'a_owner@synthetic.test', password: h.PASSWORD}});
    await call('login wrong', 'POST', '/users/login', {body: {username: 'a_owner@synthetic.test', password: 'no'}});
    await call('login unknown', 'POST', '/users/login', {body: {username: 'none@synthetic.test', password: 'no'}});
    await call('logout', 'POST', '/users/logout', {token: login.body.access_token, body: {}});
    await call('after logout', 'GET', '/users/me', {token: login.body.access_token});

    await call('email login new', 'POST', '/users/email-login', {body: {email: 'code@synthetic.test', business_url_handle: 'biz-a'}});
    await call('email login bad', 'POST', '/users/email-login', {body: {email: 'x', business_id: B}});
    await call('email login unknown business', 'POST', '/users/email-login', {body: {email: 'code@synthetic.test', business_url_handle: 'none'}});
    const {one_time_email_password} = await h.knex('users').where({email: 'code@synthetic.test'}).first();
    const confirm = {email: 'code@synthetic.test', business_id: B};
    await call('confirm wrong', 'POST', '/users/email-confirmation', {body: {...confirm, one_time_password: 'zzzzzz'}});
    await call('confirm', 'POST', '/users/email-confirmation', {body: {...confirm, one_time_password: one_time_email_password}});

    const phone = fakePhone(h);
    const sendCode = (phone_number) => h.api('POST', '/users/phone-login', {body: {phone_number, turnstile_token: phone.pass()}});
    await call('phone login', 'POST', '/users/phone-login', {body: {phone_number: '+14155550199', turnstile_token: phone.pass()}});
    await call('phone login bad', 'POST', '/users/phone-login', {body: {phone_number: '+1'}});
    await call('phone verify wrong', 'POST', '/users/phone-verification', {body: {phone_number: '+14155550199', verification_code: '0', business_id: B}});
    await call('phone verify new', 'POST', '/users/phone-verification', {body: {phone_number: '+14155550199', verification_code: CODE, business_id: B}});
    await sendCode('+14155550199');
    await call('phone verify existing', 'POST', '/users/phone-verification', {body: {phone_number: '+14155550199', verification_code: CODE, business_url_handle: 'biz-b', request_new_token: true}});
    await sendCode('+14155550198');
    await call('phone verify signed in', 'POST', '/users/phone-verification-auth', {token: outsider.token, body: {phone_number: '+14155550198', verification_code: CODE, business_id: B}});

    await call('customer object', 'POST', '/users/create-customer-object', {token: a.customer.token, body: {business_id: B}});
    await call('customer object refused', 'POST', '/users/create-customer-object', {token: outsider.token, body: {business_id: B}});

    const patch = (name, id, actor, body) => call(name, 'PATCH', `/users/${id}`, {token: actor.token, body});
    const self = {full_name: 'Renamed', email: a.employee.email, phone_number: a.employee.phone_number, temp_business_id: B};
    await patch('update self', a.employee.id, a.employee, attrs(self));
    await patch('update self taken email', a.employee.id, a.employee, attrs({...self, email: a.owner.email}));
    await patch('update self taken phone', a.employee.id, a.employee, attrs({...self, phone_number: a.owner.phone_number}));
    await patch('update self bad email', a.employee.id, a.employee, attrs({...self, email: 'x'}));
    await patch('update by outsider', a.employee.id, outsider, attrs(self));
    await patch('owner updates foreign user', b.employee.id + 0, a.manager, attrs({temp_business_id: B}));
    const second = await h.insert('venues', {business_id: B, display_name: 'Second', address1: '2', city: 'T', country: 'US', zip: '0'});
    await patch('owner relinks employee', a.employee.id, a.owner, attrs({temp_business_id: B}, {relationships: {
        venues: {data: [{type: 'venues', id: String(second.id)}, {type: 'venues', id: String(b.venue.id)}]},
        services: {data: []},
    }}));
    await rows('venue links after update', 'user_venues', ['user_id', 'venue_id', 'business_id']);
    await rows('service links after update', 'user_services', ['employee_id', 'service_id', 'business_id']);

    const del = (name, id, actor, businessId = B) => call(name, 'DELETE', `/users/${id}`,
        {token: actor.token, headers: {business_id: String(businessId)}});
    await del('remove owner', a.owner.id, a.admin);
    await del('manager removes manager', a.admin.id, a.manager);
    await del('customer removes employee', a.employee.id, a.customer);
    await del('owner removes manager', a.manager.id, a.owner);
    await del('customer removes self', a.customer.id, a.customer);
    await rows('members after removal', 'user_businesses', ['user_id', 'business_id']);
});

test('business resources', async () => {
    const {a, b} = await world();
    const B = a.business.id;
    const token = a.owner.token;
    const attrs = (attributes, relationships) => ({data: {attributes, ...(relationships ? {relationships} : {})}});
    await call('create business', 'POST', '/businesses', {token, body: attrs({display_name: 'Third Shop', country: 'US', city: 'C', zip: '1', address1: 'x', registration_type: 'company', company_legal_name: 'Third', url_handle: 'ignored'})});
    await call('create business same name', 'POST', '/businesses', {token, body: attrs({display_name: 'Third Shop', country: 'US', city: 'C', zip: '1', address1: 'x', registration_type: 'company', company_legal_name: 'Third', android_package_name: 'bad'})});
    await rows('new business rows', 'legal_documents', ['business_id']);
    await call('update business', 'PATCH', `/businesses/${B}`, {token, body: attrs({display_name: 'Renamed'})});
    await call('update business taken handle', 'PATCH', `/businesses/${B}`, {token, body: attrs({url_handle: 'biz-b'})});
    await call('update foreign business', 'PATCH', `/businesses/${b.business.id}`, {token, body: attrs({display_name: 'x'})});

    const staff = [{type: 'users', id: String(a.employee.id)}, {type: 'users', id: String(b.employee.id)}];
    for (const [resource, extra] of [['venues', {address1: 'x', city: 'c', country: 'US', zip: '1'}],
        ['services', {description: 'd', price_in_cents: 100, duration_in_minutes: 30}]]) {
        const created = await call(`create ${resource}`, 'POST', `/${resource}`, {token, body: attrs({business_id: B, display_name: 'New', ...extra})});
        const id = created.body.data.id;
        await call(`create ${resource} refused`, 'POST', `/${resource}`, {token: a.customer.token, body: attrs({business_id: B, display_name: 'No', ...extra})});
        await call(`update ${resource}`, 'PATCH', `/${resource}/${id}`, {token, body: attrs({display_name: 'Changed'},
            {employees: {data: staff}, [resource === 'venues' ? 'services' : 'venues']: {data: []}})});
        await rows(`links after updating ${resource}`, resource === 'venues' ? 'user_venues' : 'user_services',
            resource === 'venues' ? ['user_id', 'venue_id'] : ['employee_id', 'service_id']);
        await rows(`service venues after updating ${resource}`, 'service_venues', ['service_id', 'venue_id']);
        await call(`delete ${resource}`, 'DELETE', `/${resource}/${id}`, {token});
        await call(`delete ${resource} again`, 'DELETE', `/${resource}/${id}`, {token});
        await call(`update deleted ${resource}`, 'PATCH', `/${resource}/${id}`, {token, body: attrs({display_name: 'x'})});
    }

    const crud = async (resource, create, change, existing) => {
        const created = await call(`create ${resource}`, 'POST', `/${resource}`, {token, body: attrs(create)});
        await call(`create ${resource} refused`, 'POST', `/${resource}`, {token: b.owner.token, body: attrs(create)});
        await call(`create ${resource} empty`, 'POST', `/${resource}`, {token, body: {}});
        const id = created.body?.data?.id ?? existing;
        await call(`update ${resource}`, 'PATCH', `/${resource}/${id}`, {token, body: attrs(change)});
        await call(`delete ${resource} refused`, 'DELETE', `/${resource}/${id}`, {token: b.owner.token});
        await call(`delete ${resource}`, 'DELETE', `/${resource}/${id}`, {token});
    };
    await crud('faqs', {business_id: B, question: 'q', answer: 'a'}, {question: 'q2'});
    await crud('employee-schedules', {business_id: B, venue_id: a.venue.id, employee_id: a.employee.id, monday1_start: '09:00', monday1_end: '12:00'}, {monday1_end: '13:00'});
    await crud('images', {business_id: B, image_url: 'http://i/2'}, {});
    // A booking has one review, once it is over.
    await h.knex('reviews').where({id: a.review.id}).del();
    await h.finishBooking(a.booking);
    await crud('reviews', {business_id: B, venue_id: a.venue.id, booking_id: a.booking.id, service_id: a.service.id, employee_id: a.employee.id, rating: 4}, {comments: 'c'});
    await call('create reviews without venue', 'POST', '/reviews', {token, body: attrs({business_id: B, booking_id: a.booking.id, service_id: a.service.id, employee_id: a.employee.id, rating: 4})});
    await crud('transactions', {business_id: B, booking_id: a.booking.id, amount_in_cents: 1, payment_method_type: 'cash'}, {amount_in_cents: 2}, a.transaction.id);
    await crud('device-tokens', {token: 'device-1', platform: 'android', business_id: B}, {});
    await call('update legal', 'PATCH', `/legal-documents/${a.legal.id}`, {token, body: attrs({about_business: 'new'})});
    await call('delete legal', 'DELETE', `/legal-documents/${a.legal.id}`, {token});
    const notification = {business_id: B, user_ids: JSON.stringify([a.customer.id, b.customer.id]), push_title: 't', push_message: 'm', email_subject: 's', email_body: 'b', is_email: true};
    await call('notify', 'POST', '/notifications', {token, body: attrs(notification)});
    await call('notify incomplete', 'POST', '/notifications', {token, body: attrs({business_id: B})});
    await call('notify refused', 'POST', '/notifications', {token: a.employee.token, body: attrs(notification)});
    await delivered(1);
    await call('read notification', 'GET', '/notifications/1', {token: a.customer.token});
    await call('delete notification', 'DELETE', '/notifications/1', {token});
    const room = {data: {attributes: {business_id: B, title: 't'}, relationships: {users: {data: [{id: String(a.customer.id)}]}}}};
    await call('open room', 'POST', '/message-rooms', {token, body: room});
    await call('reopen room', 'POST', '/message-rooms', {token, body: room});
    await call('room without data', 'POST', '/message-rooms', {token, body: {}});
    await call('send message', 'POST', '/messages', {token, body: attrs({business_id: B, room_id: 1, message_body: 'hi'})});
    await call('send message to unknown room', 'POST', '/messages', {token, body: attrs({business_id: B, room_id: 9, message_body: 'hi'})});
    await call('customer unread', 'GET', `/users?id=me&business_id=${B}`, {token: a.customer.token});
    await call('customer reads room', 'GET', '/message-rooms/1', {token: a.customer.token});
    await call('delete message', 'DELETE', '/messages/1', {token});
    await call('delete room', 'DELETE', '/message-rooms/1', {token});
    await call('apple', 'POST', '/apple', {body: {}});
});

test('matches the recorded contract', () => {
    if (process.env.UPDATE_SNAPSHOT === '1') {
        const lines = Object.entries(recorded).map(([k, v]) => `${JSON.stringify(k)}: ${JSON.stringify(v)}`);
        fs.writeFileSync(SNAPSHOT, `{\n${lines.join(',\n')}\n}\n`);
        return;
    }
    assert.ok(fs.existsSync(SNAPSHOT), 'API contract snapshot missing. Set UPDATE_SNAPSHOT=1 to write it explicitly');
    const expected = Object.fromEntries(Object.entries(JSON.parse(fs.readFileSync(SNAPSHOT, 'utf8')))
        .map(([name, value]) => [name, stable(value)]));
    const names = new Set([...Object.keys(expected), ...Object.keys(recorded)]);
    const differing = [...names].filter((n) => JSON.stringify(expected[n]) !== JSON.stringify(recorded[n]));
    const detail = differing.slice(0, 8).map((n) => `${n}\n  was ${JSON.stringify(expected[n])?.slice(0, 600)}\n  now ${JSON.stringify(recorded[n])?.slice(0, 600)}`);
    assert.strictEqual(differing.length, 0, `${differing.length} responses changed:\n${detail.join('\n')}`);
});
