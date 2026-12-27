'use strict';
// What endpoints of the same kind have in common, and what a server without optional services says.
const {test, before, after, beforeEach} = require('node:test');
const assert = require('node:assert');
const h = require('../security/harness');

const INTEGRATIONS = ['STRIPE_SECRET', 'MAILGUN_API_KEY', 'S3_BUCKET', 'APPLE_CLIENT_IDS',
    'GOOGLE_CLIENT_IDS', 'FACEBOOK_APP_ID', 'FACEBOOK_APP_SECRET'];
const environment = {...process.env};
let a, b;
before(h.start);
after(h.stop);
beforeEach(async () => {
    ({a, b} = await h.seed());
    Object.assign(process.env, Object.fromEntries(INTEGRATIONS.filter((n) => environment[n]).map((n) => [n, environment[n]])));
});

const send = (method, url, attributes, token = a.owner.token) => h.api(method, url, {token, body: {data: {attributes}}});

test('a deleted review is gone for every request', async () => {
    const review = await h.insert('reviews', {business_id: a.business.id, venue_id: a.venue.id, service_id: a.service.id,
        employee_id: a.employee.id, booking_id: a.booking.id, customer_id: a.customer.id, rating: 5});
    const url = `/reviews/${review.id}`;
    assert.strictEqual((await h.api('DELETE', url, {token: a.owner.token})).status, 204);
    const {deleted_at} = await h.knex('reviews').where({id: review.id}).first();
    assert.strictEqual((await h.api('GET', url, {token: a.owner.token})).status, 404);
    assert.strictEqual((await send('PATCH', url, {comments: 'again'})).status, 404);
    assert.strictEqual((await h.api('DELETE', url, {token: a.owner.token})).status, 404);
    assert.deepStrictEqual(await h.knex('reviews').where({id: review.id}).first('deleted_at', 'comments'), {deleted_at, comments: null});
});

test('the schedule list applies every filter, and needs one', async () => {
    const add = (world, employee) => h.insert('employee_schedules',
        {business_id: world.business.id, venue_id: world.venue.id, employee_id: employee.id, monday1_start: '09:00', monday1_end: '12:00'});
    const own = await add(a, a.employee);
    await add(a, a.manager);
    const list = async (query) => h.api('GET', `/employee-schedules${query}`, {token: a.owner.token});
    const ids = (res) => res.body.data.map(({id}) => Number(id));
    assert.deepStrictEqual(ids(await list(`?business_id=${a.business.id}&employee_id=${a.employee.id}`)), [own.id]);
    assert.strictEqual(ids(await list(`?business_id=${a.business.id}`)).length, 2);
    assert.strictEqual((await list(`?business_id=${b.business.id}&employee_id=${a.employee.id}`)).status, 403);
    assert.strictEqual((await list('')).status, 400);
});

test('lists keep their order when a record is changed', async () => {
    const rows = [];
    for (const question of ['one', 'two', 'three']) rows.push((await h.insert('faqs', {business_id: a.business.id, question, answer: 'A'})).id);
    await send('PATCH', `/faqs/${rows[0]}`, {answer: 'changed'});
    const res = await h.api('GET', `/faqs?business_id=${a.business.id}`, {token: a.owner.token});
    assert.deepStrictEqual(res.body.data.map(({id}) => Number(id)), rows);
});

test('a notification with nothing to send is refused', async () => {
    const res = await send('POST', '/notifications', {business_id: a.business.id, user_ids: JSON.stringify([a.customer.id]),
        push_title: 'Only a title', push_message: '', email_subject: '', email_body: '', is_push: true, is_email: true});
    assert.strictEqual(res.status, 400, res.text);
    assert.strictEqual((await h.knex('notifications')).length, 0);
});

test('anybody can ask which services the server has, and learns no more than that', async () => {
    process.env.APPLE_CLIENT_IDS = ' com.example.corebase, com.example.corebase.web ';
    process.env.GOOGLE_CLIENT_IDS = 'synthetic-google-client';
    process.env.FACEBOOK_APP_ID = 'synthetic-facebook-id';
    const all = await h.api('GET', '/features');
    assert.deepStrictEqual(all.body, {data: {email: true, sms: true, security_check: true, security_check_page: true,
        card_payments: true, apple_sign_in: true, google_sign_in: true, facebook_sign_in: false,
        file_uploads: false, push: false}});
    process.env.FACEBOOK_APP_SECRET = 'synthetic-facebook-secret';
    process.env.APPLE_CLIENT_IDS = ' , ';
    const partial = (await h.api('GET', '/features')).body.data;
    assert.strictEqual(partial.apple_sign_in, false);
    assert.strictEqual(partial.facebook_sign_in, true);
    for (const name of INTEGRATIONS) delete process.env[name];
    const none = await h.api('GET', '/features');
    assert.deepStrictEqual(none.body, {data: {email: false, sms: true, security_check: true, security_check_page: true,
        card_payments: false, apple_sign_in: false, google_sign_in: false, facebook_sign_in: false,
        file_uploads: false, push: false}});
});

test('without email no code is promised', async () => {
    delete process.env.MAILGUN_API_KEY;
    const login = await h.api('POST', '/users/email-login', {body: {email: 'casey@synthetic.test'}});
    assert.strictEqual(login.status, 503, login.text);
    assert.strictEqual(await h.knex('users').where({email: 'casey@synthetic.test'}).first(), undefined);
    await h.knex('users').where({id: a.owner.id}).update({is_email_verified: false});
    const password = await h.api('POST', '/users/login', {body: {username: 'a_owner@synthetic.test', password: h.PASSWORD}});
    assert.strictEqual(password.status, 403);
    assert.doesNotMatch(password.text, /We have sent/);
});
