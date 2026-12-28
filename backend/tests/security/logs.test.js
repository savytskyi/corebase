'use strict';
// What reaches the logs and the error reporting service: enough to find a problem, and no
// personal data, passwords, codes or tokens.
const test = require('node:test');
const assert = require('node:assert');
const h = require('./harness');

const lines = [];
let realLog;
test.before(async () => {
    await h.start();
    realLog = console.log;
    console.log = (...args) => lines.push(require('util').format(...args));
});
test.beforeEach(async () => { await h.reset(); lines.length = 0; });
test.after(async () => { console.log = realLog; await h.stop(); });

const attrs = (attributes) => ({data: {attributes}});
function assertClean(...secrets) {
    const text = lines.join('\n');
    for (const secret of [...secrets, '$2a$', '$2b$']) assert.ok(!text.includes(secret), `logged ${secret}:\n${text}`);
    return text;
}

test('a failing query is logged without its values', async () => {
    await h.knex.raw("alter table users add constraint logs_test check (email not like 'private%')");
    try {
        const res = await h.api('POST', '/users/signup', {body: attrs({email: 'private@synthetic.test', full_name: 'Private Name',
            phone_number: '+14155550123', password: 'my-secret-password'})});
        assert.strictEqual(res.status, 500);
        const text = assertClean('private@synthetic.test', 'Private Name', '+14155550123', 'my-secret-password');
        assert.match(text, /POST \/users\/signup/);
        assert.match(text, /logs_test/, 'still tells what went wrong');
        assert.match(text, /\n\s+at /, 'and where');
    } finally {
        await h.knex.raw('alter table users drop constraint logs_test');
    }
});

test('a provider that quotes the recipient does not put them in the logs', async () => {
    const {a} = await h.seed();
    lines.length = 0;
    h.on('mail.send', async ({to}) => { throw Object.assign(new Error(`'to' parameter is not valid: ${to} (+1 415-555-0123)`), {details: to, status: 400}); });
    await h.api('POST', '/users/email-login', {body: {email: 'private@synthetic.test'}});
    await h.api('POST', '/users', {token: a.owner.token, body: attrs({email: 'hire@synthetic.test', temp_business_id: a.business.id, is_employee: true})});
    await h.api('DELETE', `/bookings/${a.booking.id}`, {token: a.owner.token});
    const notification = await h.api('POST', '/notifications', {token: a.owner.token, body: attrs({business_id: a.business.id, user_ids: [a.customer.id],
        push_title: '', push_message: '', email_subject: 'Hi', email_body: 'Hi', is_email: true})});
    await h.waitForDelivery(notification.body.data.id);
    const text = assertClean('@synthetic.test', '555-0123');
    assert.match(text, /not valid/);
});

test('error reports carry no body, headers or account', async () => {
    const {reportError} = require('../../utils/log');
    const {rollbar} = require('../../utils/rollbar');
    const reports = [];
    test.mock.method(rollbar, 'error', (...args) => reports.push(args));
    try {
        const user = {id: 7, email: 'private@synthetic.test', password: 'hash-of-password'};
        const cause = new Error('Bearer abcdefghijklmnopqrstuvwxyz refused for private@synthetic.test');
        const err = Object.assign(new Error('failed for private@synthetic.test', {cause}), {detail: 'Key (email)=(private@synthetic.test)', config: {password: 'hunter2'}});
        reportError('POST /x', err, {method: 'POST', path: '/x', state: {user}, request: {method: 'POST', url: '/x?access_token=tok', header: {authorization: 'Bearer tok-en'}, body: {password: 'hunter2'}}});
        const [[reported, context]] = reports;
        assert.deepStrictEqual(context, {request_method: 'POST', request_path: '/x', user_id: 7});
        const everything = require('util').inspect([reported, context], {depth: 9, showHidden: true}) + reported.stack;
        for (const secret of ['private@', 'hunter2', 'hash-of', 'tok-en', 'abcdefghij']) assert.ok(!everything.includes(secret), everything);
        assert.match(reported.stack, /logs\.test\.js/);
    } finally {
        test.mock.restoreAll();
    }
});

test('redaction', () => {
    const {redact} = require('../../utils/log');
    for (const [text, expected] of [
        ['to a.b+c@example.test, now', 'to [email], now'],
        ['call +1 (415) 555-0123.', 'call [phone].'],
        ['Authorization: Bearer abc.def-1', 'Authorization: Bearer [secret]'],
        ['GET https://graph.test/me?access_token=1&x=2 failed', 'GET https://graph.test/me?[query] failed'],
        [`token ${'aB3_-'.repeat(9)} is bad`, 'token [secret] is bad'],
        ['connect postgres://corebase:p@ss/w0rd@db:5432/corebase', 'connect postgres://[secret]@db:5432/corebase'],
        ['redis://:hunter2@cache.internal:6379 refused', 'redis://[secret]@cache.internal:6379 refused'],
        ['Invalid API Key provided: sk_live_abc123', 'Invalid API Key provided: [secret]'],
        ['{"password":"hunter2","id":7} api_key=abc', '{"password":"[secret]","id":7} api_key=[secret]'],
        ['password authentication failed for user "corebase"', 'password authentication failed for user "corebase"'],
        ['at run (/app/node_modules/@koa/cors/index.js:10:5)', 'at run (/app/node_modules/@koa/cors/index.js:10:5)'],
        ['booking 12 of 2026-12-25 at 10:30, pi_3Nabc', 'booking 12 of 2026-12-25 at 10:30, pi_3Nabc'],
    ]) assert.strictEqual(redact(text), expected);
});
