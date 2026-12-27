'use strict';
// Signing in by phone: no fixed code, and no SMS without a security check.
const test = require('node:test');
const assert = require('node:assert');
const {ENVIRONMENT, CODE, fakePhone} = require('../fake_phone');

const h = require('./harness');

let phone, world;
test.before(h.start);
test.after(h.stop);
test.beforeEach(async () => {
    Object.assign(process.env, ENVIRONMENT);
    world = await h.seed();
    phone = fakePhone(h);
});

const NUMBER = '+14155550199';
const send = (body, token) => h.api('POST', `/users/phone-login${token ? '-auth' : ''}`, {token, body: {phone_number: NUMBER, ...body}});
const confirm = (code) => h.api('POST', '/users/phone-verification',
    {body: {phone_number: NUMBER, verification_code: code, business_id: String(world.a.business.id), request_new_token: true}});

test('each SMS takes a check of its own', async () => {
    const token = phone.pass();
    assert.strictEqual((await send()).status, 400);
    assert.strictEqual((await send({turnstile_token: 'invented'})).status, 400);
    assert.deepStrictEqual(phone.sent(), []);
    assert.strictEqual((await send({turnstile_token: token})).status, 200);
    assert.strictEqual((await send({turnstile_token: token})).status, 400);
    assert.deepStrictEqual(phone.sent(), [NUMBER]);

    assert.ok(!(await confirm('111111')).body.access_token);
    const res = await confirm(CODE);
    assert.strictEqual(res.status, 200, res.text);
    assert.ok(res.body.access_token);
});

test('somebody who is signed in takes the check, too', async () => {
    const {token} = world.a.customer;
    assert.strictEqual((await send({}, token)).status, 400);
    assert.strictEqual((await send({turnstile_token: phone.pass()}, token)).status, 200);
});

test('without its secret the check can not be passed over', async () => {
    delete process.env.TURNSTILE_SECRET_KEY;
    assert.strictEqual((await send({turnstile_token: phone.pass()})).status, 503);
    assert.deepStrictEqual(phone.sent(), []);
    const {data} = (await h.api('GET', '/features')).body;
    assert.deepStrictEqual([data.sms, data.security_check, data.security_check_page], [false, false, false]);
});

test('the page for the mobile app runs nothing but the check', async () => {
    const res = await h.api('GET', '/security-check');
    assert.strictEqual(res.status, 200);
    assert.match(res.headers.get('content-type'), /^text\/html/);
    const policy = res.headers.get('content-security-policy');
    const [, nonce] = policy.match(/script-src 'nonce-([^']+)' 'strict-dynamic'/);
    assert.match(policy, /default-src 'none'.*frame-ancestors 'none'/);
    assert.doesNotMatch(policy, /unsafe/);
    for (const [tag] of res.text.matchAll(/<script[^>]*>/g)) assert.ok(tag.includes(`nonce="${nonce}"`), tag);
    assert.ok(res.text.includes(ENVIRONMENT.TURNSTILE_SITE_KEY));
    assert.ok(!res.text.includes('mock'));
    assert.notStrictEqual((await h.api('GET', '/security-check')).headers.get('content-security-policy'), policy);
});

test('without a site key there is no page, and the app is told', async () => {
    delete process.env.TURNSTILE_SITE_KEY;
    assert.strictEqual((await h.api('GET', '/security-check')).status, 503);
    const {data} = (await h.api('GET', '/features')).body;
    assert.deepStrictEqual([data.sms, data.security_check, data.security_check_page], [true, true, false]);
});
