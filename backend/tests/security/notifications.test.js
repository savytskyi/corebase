'use strict';
// Who is notified, how many at once, and what is recorded about the delivery.
const {test, before, after, beforeEach} = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const {fork} = require('node:child_process');
const {once} = require('node:events');
const h = require('./harness');

let a;
before(h.start);
after(h.stop);
beforeEach(async () => { ({a} = await h.seed()); });

const notify = (userIds, extra = {}) => h.api('POST', '/notifications', {token: a.manager.token, body: {data: {attributes: {
    business_id: a.business.id, push_title: 'Title', push_message: 'Message', email_subject: 'Subject', email_body: 'Body',
    is_push: true, is_email: true, user_ids: JSON.stringify(userIds), ...extra}}}});
const device = (user, token) => h.insert('device_tokens', {business_id: a.business.id, user_id: user.id, platform: 'ios', token});

// Delivery goes on after the response: waits until everybody has a result.
async function delivered(id) {
    for (let i = 0; i < 600; i++) {
        const open = await h.knex('notification_users').where({notification_id: id, is_sent: false, is_failed: false}).first();
        if (!open) return h.knex('notifications').where({id}).first();
        await new Promise((resolve) => setTimeout(resolve, 50));
    }
    throw new Error('The notification was not delivered');
}

test('the counters and the recipients say what really happened', async () => {
    await device(a.customer, 'good');
    await device(a.employee, 'gone');
    await h.knex('users').where({id: a.admin.id}).update({email: null});
    h.on('push.sendPush', async (_, tokens) => tokens.map((token) => ({token, error: token === 'gone' ? 'Not registered' : null})));
    h.on('mail.send', async ({to}) => {
        if (to === a.employee.email) throw Object.assign(new Error('Mailbox unavailable'), {status: 400});
        return {};
    });
    const res = await notify([a.customer.id, a.employee.id, a.admin.id]);
    assert.strictEqual(res.status, 201, res.text);
    const sent = await delivered(res.body.data.id);
    assert.deepStrictEqual([sent.push_success, sent.push_errors, sent.email_success, sent.email_errors, sent.sms_success], [1, 1, 1, 1, 0]);
    const people = await h.knex('notification_users').orderBy('user_id');
    const result = Object.fromEntries(people.map((p) => [p.user_id, [p.is_sent, p.is_failed, p.error]]));
    assert.deepStrictEqual(result, {
        [a.customer.id]: [true, false, null],
        [a.employee.id]: [false, true, 'Not registered'],
        [a.admin.id]: [false, true, 'No device or email address to send to'],
    });
});

test('nothing is recorded as sent when email is not configured', async () => {
    h.on('mail.send', async () => null);
    const sent = await delivered((await notify([a.customer.id])).body.data.id);
    assert.deepStrictEqual([sent.email_success, sent.email_errors], [0, 1]);
});

test('text messages are refused, and never recorded as sent', async () => {
    const res = await notify([a.customer.id], {is_sms: true, sms_body: 'Hello'});
    assert.strictEqual(res.status, 400);
    assert.match(res.text, /not supported/);
    assert.strictEqual((await h.knex('notifications')).length, 0);
    // What the web client used to send with every notification.
    const old = await notify([a.customer.id], {is_sms: true});
    assert.strictEqual(old.status, 201);
    assert.strictEqual((await delivered(old.body.data.id)).is_sms, false);
});

test('people who left or whose membership is switched off are not contacted', async () => {
    await h.knex('user_businesses').where({user_id: a.customer.id}).update({enabled: false});
    assert.strictEqual((await notify([a.customer.id])).status, 400);
    const res = await notify([a.customer.id, a.employee.id]);
    await delivered(res.body.data.id);
    assert.deepStrictEqual((await h.knex('notification_users')).map((r) => r.user_id), [a.employee.id]);
    assert.deepStrictEqual(h.called('mail.send').map((c) => c.args[0].to), [a.employee.email]);
});

test('a notification reaches more people than one statement has room for', async () => {
    const {rows} = await h.knex.raw(`insert into users (full_name) select 'P' || n from generate_series(1, 7000) n returning id`);
    const ids = rows.map((r) => r.id);
    await h.knex.raw('insert into user_businesses (user_id, business_id, is_customer) select unnest(?::int[]), ?, true', [ids, a.business.id]);
    const res = await notify(ids, {is_email: false});
    assert.strictEqual(res.status, 201, res.text.slice(0, 300));
    await delivered(res.body.data.id);
    assert.strictEqual((await h.knex('notification_users')).length, 7000);
});

test('push uses the current Firebase API, 500 devices at a time, and reports each', async () => {
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'push-')), 'account.json');
    fs.writeFileSync(file, '{}');
    // By its full path: the harness replaces the module for the app only.
    const {sendPush} = require(path.resolve(__dirname, '../../utils/push.js'));
    const tokens = Array.from({length: 1100}, (_, i) => `t${i}`);
    assert.strictEqual((await sendPush(1, ['x'], 'a', 'b'))[0].error, 'Push notifications are not configured');

    process.env.FIREBASE_SERVICE_ACCOUNT_PATH = file;
    try {
        h.on('messaging.sendEachForMulticast', async (message) => {
            if (message.tokens[0] === 't500') throw new Error('Firebase is away');
            return {responses: message.tokens.map((t) => (t === 't3' ? {success: false, error: {code: 'x', message: 'Gone'}} : {success: true}))};
        });
        const results = await sendPush(1, tokens, 'Title', 'Text');
        assert.deepStrictEqual(h.called('messaging.').map((c) => [c.name, c.args[0].tokens.length]),
            [500, 500, 100].map((n) => ['messaging.sendEachForMulticast', n]));
        assert.deepStrictEqual(h.called('messaging.')[0].args[0].notification, {title: 'Title', body: 'Text'});
        assert.deepStrictEqual(results.map((r) => r.token), tokens);
        assert.deepStrictEqual([results[2].error, results[3].error, results[700].error, results[1099].error],
            [null, 'Gone', 'Firebase is away', null]);
    } finally {
        delete process.env.FIREBASE_SERVICE_ACCOUNT_PATH;
        fs.rmSync(path.dirname(file), {recursive: true});
    }
});

// ---- Shared devices ----

const register = (user, token, extra = {}) => h.api('POST', '/device-tokens', {token: user.token,
    body: {data: {attributes: {token, platform: 'ios', business_id: a.business.id, ...extra}}}});
const ownersOf = async (token) => (await h.knex('device_tokens').where({token})).map((row) => row.user_id);

async function pushedTo(user) {
    const before = h.called('push.sendPush').length;
    const res = await notify([user.id], {is_email: false});
    assert.strictEqual(res.status, 201, res.text);
    await delivered(res.body.data.id);
    return h.called('push.sendPush').slice(before).flatMap(({args}) => args[1]);
}

test('a shared device gets the messages of whoever signed in last, and no longer those of others', async () => {
    assert.strictEqual((await register(a.customer, 'shared')).status, 201);
    assert.deepStrictEqual(await pushedTo(a.customer), ['shared']);

    // The first person never signed out, or their session ran out.
    const res = await register(a.employee, 'shared', {platform: 'android'});
    assert.strictEqual(res.status, 201, res.text);
    assert.deepStrictEqual([res.body.data.attributes.user_id, res.body.data.attributes.platform], [a.employee.id, 'android']);
    assert.deepStrictEqual(await ownersOf('shared'), [a.employee.id]);
    assert.deepStrictEqual(await pushedTo(a.customer), []);
    assert.deepStrictEqual(await pushedTo(a.employee), ['shared']);

    // The first person signs out later, somewhere else: it is not their device any more.
    await h.api('POST', '/users/logout', {token: a.customer.token, body: {device_token: 'shared'}});
    assert.deepStrictEqual(await ownersOf('shared'), [a.employee.id]);
});

test('registering a device again changes nothing, and people registering it at once leave one owner', async () => {
    const first = await register(a.customer, 'mine');
    const again = await register(a.customer, 'mine');
    assert.strictEqual(again.body.data.id, first.body.data.id);

    const answers = await Promise.all([a.customer, a.employee, a.manager, a.admin].map((user) => register(user, 'contested')));
    for (const res of answers) assert.strictEqual(res.status, 201, res.text);
    assert.strictEqual((await ownersOf('contested')).length, 1);
});

test('a device is only taken over by people of the business', async () => {
    await register(a.customer, 'shared');
    const outsider = await h.createUser('stranger');
    assert.strictEqual((await register(outsider, 'shared')).status, 403);
    assert.deepStrictEqual(await ownersOf('shared'), [a.customer.id]);
});

for (const stage of ['before', 'accepted']) {
    test(`restart records an uncertain delivery interrupted ${stage === 'before' ? 'before' : 'after'} provider acceptance`,
        {timeout: 20000}, async (t) => {
            async function start(mode) {
                const child = fork(path.join(__dirname, 'notification_worker.js'), [mode], {stdio: ['ignore', 'inherit', 'inherit', 'ipc']});
                t.after(async () => {
                    if (child.exitCode === null && child.signalCode === null) {
                        child.kill();
                        await once(child, 'exit');
                    }
                });
                const [message] = await Promise.race([
                    once(child, 'message'),
                    once(child, 'exit').then(() => { throw new Error('Notification worker exited before startup'); }),
                ]);
                return {child, url: message.url};
            }
            const {child, url} = await start(stage);
            const milestone = once(child, 'message');
            const response = await fetch(url + '/notifications', {method: 'POST',
                headers: {authorization: `Bearer ${a.manager.token}`, 'content-type': 'application/json'},
                body: JSON.stringify({data: {attributes: {business_id: a.business.id, is_email: true,
                    push_title: '', push_message: '', email_subject: 'Restart test', email_body: 'Message',
                    user_ids: [a.customer.id]} } }),
            });
            const result = await response.json();
            assert.equal(response.status, 201, JSON.stringify(result));
            const {data: {id}} = result;
            assert.equal((await milestone)[0], stage === 'before' ? 'before acceptance' : 'after acceptance');
            child.kill('SIGKILL');
            await once(child, 'exit');
            const delivery = () => h.knex('notification_users').where({notification_id: id, user_id: a.customer.id}).first();
            assert.equal((await delivery()).delivery_state, 'sending');
            const neverStarted = await h.insert('notification_users', {notification_id: id, user_id: a.employee.id,
                business_id: a.business.id, created_at: new Date(), updated_at: new Date()});
            await start('recover');
            const row = await delivery();
            assert.deepEqual([row.delivery_state, row.is_sent, row.is_failed], ['uncertain', false, false]);
            assert.equal((await h.knex('notification_users').where({id: neverStarted.id}).first()).delivery_state, 'interrupted');
            assert.equal((await delivered((await notify([a.customer.id], {is_push: false})).body.data.id)).email_success, 1);
        });
}
