'use strict';
// What only development servers allow. Every other suite runs in production mode (see ../services.js),
// and here the same requests are made in both modes.
const test = require('node:test');
const assert = require('node:assert');
const h = require('./harness');

let w;
test.before(h.start);
test.after(h.stop);
test.beforeEach(async () => { w = await h.seed(); });

async function inDevelopment(run) {
    const {NODE_ENV, TURNSTILE_SECRET_KEY} = process.env;
    process.env.NODE_ENV = 'development';
    delete process.env.TURNSTILE_SECRET_KEY;
    try {
        await run();
    } finally {
        Object.assign(process.env, {NODE_ENV, TURNSTILE_SECRET_KEY});
    }
}

const phone_number = '+14155550199';
const send = () => h.api('POST', '/users/phone-login', {body: {phone_number}});
const verify = () => h.api('POST', '/users/phone-verification',
    {body: {phone_number, verification_code: '111111', business_id: String(w.a.business.id), request_new_token: true}});

test('the suites run in production mode', () => {
    assert.strictEqual(process.env.NODE_ENV, 'production');
});

test('the fixed phone code signs in on a development server only', async () => {
    const refused = await send();
    assert.strictEqual(refused.status, 400, refused.text);
    assert.match(refused.text, /security check/);
    // Stands in for Twilio, which has not sent this code to anybody.
    h.on('twilio.verify.v2.services.verificationChecks.create', async () => ({status: 'pending'}));
    const wrong = await verify();
    assert.strictEqual(wrong.status, 400, wrong.text);
    assert.ok(!wrong.body.access_token);

    await inDevelopment(async () => {
        assert.strictEqual((await send()).status, 200);
        assert.ok((await verify()).body.access_token);
    });
    assert.deepStrictEqual(h.called('twilio.verify.v2.services.verifications.create'), []);
    assert.ok(!(await verify()).body.access_token);
});

test('pages of this machine may read answers on a development server only', async () => {
    const allowed = async (origin) => (await h.api('GET', '/businesses/corebase/version', {headers: {origin}}))
        .headers.get('access-control-allow-origin');
    const local = ['http://localhost:4201', 'http://127.0.0.1:7357'];
    for (const origin of local) assert.strictEqual(await allowed(origin), null);
    await inDevelopment(async () => {
        for (const origin of local) assert.strictEqual(await allowed(origin), origin);
        assert.strictEqual(await allowed('http://localhost.evil.test'), null);
    });
});
