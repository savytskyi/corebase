'use strict';
// Operations that write several rows leave nothing behind when one write fails.
// The failure is produced by the database itself, through a temporary trigger.
const {test, before, after, beforeEach} = require('node:test');
const assert = require('node:assert');
const h = require('../security/harness');

before(h.start);
after(h.stop);

let w;
beforeEach(async () => { w = await h.seed(); });

async function failingOn(table, operation, run) {
    await h.knex.raw(`create or replace function test_fail() returns trigger language plpgsql
        as $$ begin raise exception 'forced failure'; end $$`);
    await h.knex.raw(`create trigger test_fail before ${operation} on ${table} for each row execute function test_fail()`);
    try {
        return await run();
    } finally {
        await h.knex.raw(`drop trigger test_fail on ${table}`);
    }
}

const count = async (table) => Number((await h.knex(table).count('* as n'))[0].n);
const counts = async (...tables) => Promise.all(tables.map(count));

async function unchanged(tables, table, operation, request) {
    const before = await counts(...tables);
    const response = await failingOn(table, operation, request);
    // Unexpected, so the answer is generic: nothing about the database.
    assert.strictEqual(response.status, 500, response.text);
    assert.deepStrictEqual(response.body, {status: 'error', error: 'Internal server error', errors: ['Internal server error']});
    assert.deepStrictEqual(await counts(...tables), before);
}

const post = (url, token, body) => () => h.api('POST', url, {token, body});
const attributes = (values) => ({data: {attributes: values}});

test('inviting staff', async () => {
    const {a} = w;
    await unchanged(['users', 'invites', 'user_venues', 'user_services'], 'user_venues', 'insert',
        post('/users', a.owner.token, attributes({temp_business_id: a.business.id, email: 'x@synthetic.test', is_employee: true})));
});

test('creating a business', async () => {
    await unchanged(['businesses', 'user_businesses', 'legal_documents'], 'legal_documents', 'insert',
        post('/businesses', w.outsider.token, attributes({display_name: 'Shop', country: 'US', city: 'C', zip: '1',
            address1: 'x', registration_type: 'company', company_legal_name: 'Shop'})));
});

test('accepting an invitation keeps it when the membership can not be saved', async () => {
    const {a, b} = w;
    await h.insert('invites', {business_id: a.business.id, user_id: b.employee.id, is_employee: true,
        invite_accepted: false, invite_code: 'code', created_at: new Date()});
    await unchanged(['invites', 'user_businesses', 'bearer_tokens'], 'invites', 'delete',
        post('/users/invite/login', undefined, {business_id: a.business.id, invite_code: 'code',
            email: b.employee.email, password: h.PASSWORD}));
});

test('opening a chat room', async () => {
    const {a} = w;
    await unchanged(['message_rooms', 'room_users'], 'room_users', 'insert', post('/message-rooms', a.owner.token,
        {data: {attributes: {business_id: a.business.id}, relationships: {users: {data: [{id: a.customer.id}]}}}}));
});

test('sending a notification', async () => {
    const {a} = w;
    await unchanged(['notifications', 'notification_users'], 'notification_users', 'insert',
        post('/notifications', a.owner.token, attributes({business_id: a.business.id,
            user_ids: JSON.stringify([a.customer.id]), push_title: 't', push_message: 'm', email_subject: 's', email_body: 'b', is_email: true})));
});

test('removing your own account keeps the memberships when it fails', async () => {
    const {a} = w;
    await unchanged(['user_businesses'], 'users', 'update', () => h.api('DELETE', `/users/${a.employee.id}`,
        {token: a.employee.token, headers: {business_id: String(a.business.id)}}));
});

test('an unreadable request body is a 400, not "not found"', async () => {
    const response = await h.api('POST', '/users/login', {headers: {'content-type': 'application/json'}});
    assert.strictEqual(response.status, 400);
    const broken = await fetchRaw('/users/login', '{');
    assert.strictEqual(broken.status, 400);
    assert.ok(Array.isArray(broken.body.errors));
});

async function fetchRaw(url, text) {
    const app = require('../../app');
    const server = app.listen(0, '127.0.0.1');
    await new Promise((resolve) => server.once('listening', resolve));
    const response = await fetch(`http://127.0.0.1:${server.address().port}${url}`,
        {method: 'POST', headers: {'content-type': 'application/json'}, body: text});
    const body = await response.json().catch(() => null);
    server.closeAllConnections();
    server.close();
    return {status: response.status, body};
}
