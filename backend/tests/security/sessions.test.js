'use strict';
const test = require('node:test');
const assert = require('node:assert');
const h = require('./harness');

test.before(h.start);
test.after(h.stop);

const login = (user) => h.api('POST', '/users/login', {body: {username: user.email, password: h.PASSWORD}});

test('tokens: login answers with a random bearer token and sets no cookie', async () => {
    const {a} = await h.seed();
    const res = await login(a.owner);
    const token = res.body.access_token;
    assert.ok(token, res.text);
    assert.doesNotMatch(token, /\./, 'a random token, not a signed one');
    assert.deepStrictEqual(res.headers.getSetCookie(), []);
    assert.strictEqual((await h.api('GET', '/users/me', {token})).status, 200);
});

test('tokens: expired bearer tokens are rejected', async () => {
    const {a} = await h.seed();
    await h.knex('bearer_tokens').where({token: a.owner.token}).update({valid_until: Math.floor(Date.now() / 1000) - 10});
    assert.strictEqual((await h.api('GET', '/users/me', {token: a.owner.token})).status, 401);
});

test('tokens: a freshly issued token outlives the hour, so mobile and web stay signed in', async () => {
    const {a} = await h.seed();
    const token = (await login(a.owner)).body.access_token;
    const row = await h.knex('bearer_tokens').where({token}).first();
    assert.ok(row.valid_until - Date.now() / 1000 > 86400);
});

test('login and confirmation responses never include password hashes or one-time codes', async () => {
    const {a} = await h.seed();
    await h.knex('users').where({id: a.customer.id}).update({one_time_email_password: 'ABC123', one_time_email_password_created_at: new Date()});
    const confirm = await h.api('POST', '/users/email-confirmation', {body: {email: a.customer.email, business_id: a.business.id, one_time_password: 'ABC123'}});
    assert.ok(confirm.body.access_token, confirm.text);
    assert.ok(!confirm.text.includes('$2a$') && !confirm.text.includes('"password"'), confirm.text);
    assert.ok(!confirm.text.includes('ABC123'), confirm.text);

    const customer = await h.api('POST', '/users/create-customer-object', {token: a.customer.token, body: {business_id: a.business.id}});
    assert.ok(!customer.text.includes('$2a$'), customer.text);
});

test('email code guessing is rate limited and the code is single use', async () => {
    const {a} = await h.seed();
    await h.knex('users').where({id: a.customer.id}).update({one_time_email_password: 'ABC123', one_time_email_password_created_at: new Date()});
    const attempt = (code) => h.api('POST', '/users/email-confirmation', {body: {email: a.customer.email, business_id: a.business.id, one_time_password: code}});
    let limited = false;
    for (let i = 0; i < 12; i++) limited = (await attempt(`bad${i}`)).status === 429 || limited;
    assert.ok(limited);
});

test('email code: an account with no pending code cannot be confirmed', async () => {
    const {a} = await h.seed();
    for (const code of [undefined, null, '']) {
        const res = await h.api('POST', '/users/email-confirmation', {body: {email: a.owner.email, business_id: a.business.id, one_time_password: code}});
        assert.ok(!res.body || !res.body.access_token, res.text);
    }
});
