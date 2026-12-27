'use strict';
const test = require('node:test');
const assert = require('node:assert');
const h = require('./harness');

test.before(h.start);
test.after(h.stop);

const invite = (actor, attrs) => h.api('POST', '/users', {token: actor.token, body: {data: {attributes: attrs}}});
const userRow = (id) => h.knex('users').where({id}).first();
const membership = (userId, businessId) => h.knex('user_businesses').where({user_id: userId, business_id: businessId}).first();

test('invite: cannot overwrite an existing account (takeover)', async () => {
    const {a, b} = await h.seed();
    const before = await userRow(b.owner.id);
    await invite(a.manager, {email: b.owner.email, password: 'attacker-password', full_name: 'x', temp_business_id: a.business.id, is_employee: true});
    const after = await userRow(b.owner.id);
    assert.deepStrictEqual(
        [after.password, after.full_name, after.phone_number, after.is_root_user],
        [before.password, before.full_name, before.phone_number, before.is_root_user]);
});

test('invite: an account without a password is not modified by the inviter', async () => {
    const {a} = await h.seed();
    const victim = await h.createUser('phoneonly', {password: null});
    await invite(a.manager, {email: victim.email, password: 'attacker-password', temp_business_id: a.business.id, is_employee: true});
    assert.strictEqual((await userRow(victim.id)).password, null);
});

test('invite: omitting email and phone does not update an arbitrary user', async () => {
    const {a} = await h.seed();
    const snapshot = await h.knex('users').orderBy('id');
    await invite(a.manager, {full_name: 'Overwritten', password: 'attacker-password', temp_business_id: a.business.id, is_customer: true});
    const after = await h.knex('users').whereIn('id', snapshot.map((u) => u.id)).orderBy('id');
    assert.deepStrictEqual(after.map((u) => [u.full_name, u.password]), snapshot.map((u) => [u.full_name, u.password]));
});

test('invite: client cannot set global flags', async () => {
    const {a} = await h.seed();
    await invite(a.owner, {email: 'new@synthetic.test', is_app_admin: true, is_root_user: true, is_email_verified: true, temp_business_id: a.business.id, is_employee: true});
    const created = await h.knex('users').where({email: 'new@synthetic.test'}).first();
    assert.ok(created, 'invite should still create the account');
    assert.deepStrictEqual([created.is_root_user, created.is_email_verified], [false, false]);
});

test('invite: manager cannot grant admin or manager; owner and admin can', async () => {
    const {a} = await h.seed();
    await invite(a.manager, {email: 'e1@synthetic.test', temp_business_id: a.business.id, is_admin: true});
    await invite(a.manager, {email: 'e2@synthetic.test', temp_business_id: a.business.id, is_manager: true});
    const elevated = await h.knex('invites').where({business_id: a.business.id}).andWhere((q) => q.where({is_admin: true}).orWhere({is_manager: true}));
    assert.strictEqual(elevated.length, 0);

    assert.strictEqual((await invite(a.owner, {email: 'e3@synthetic.test', temp_business_id: a.business.id, is_admin: true})).status, 201);
    assert.strictEqual((await invite(a.admin, {email: 'e4@synthetic.test', temp_business_id: a.business.id, is_manager: true})).status, 201);
    assert.strictEqual((await invite(a.manager, {email: 'e5@synthetic.test', temp_business_id: a.business.id, is_employee: true})).status, 201);
    assert.strictEqual(await h.knex('invites').where({business_id: a.business.id}).count().then((r) => Number(r[0].count)), 3);
});

test('invite: employees, customers and other businesses cannot invite', async () => {
    const {a, b} = await h.seed();
    for (const actor of [a.employee, a.customer, b.owner]) {
        const res = await invite(actor, {email: 'nope@synthetic.test', temp_business_id: a.business.id, is_employee: true});
        assert.notStrictEqual(res.status, 201);
    }
    assert.strictEqual(await h.knex('users').where({email: 'nope@synthetic.test'}).first(), undefined);
});

test('invite: an invited employee can still complete signup with the code', async () => {
    const {a} = await h.seed();
    await invite(a.owner, {email: 'hire@synthetic.test', temp_business_id: a.business.id, is_employee: true});
    const row = await h.knex('invites').where({business_id: a.business.id}).first();
    const res = await h.api('POST', '/users/invite/signup', {body: {
        business_id: a.business.id, invite_code: row.invite_code, email: 'hire@synthetic.test', password: h.PASSWORD, full_name: 'New Hire',
    }});
    assert.ok(res.body && res.body.access_token, res.text);
    const user = await h.knex('users').where({email: 'hire@synthetic.test'}).first();
    assert.strictEqual((await membership(user.id, a.business.id)).is_employee, true);
});

test('invite: signup with a wrong code sets no password and issues no token', async () => {
    const {a} = await h.seed();
    await invite(a.owner, {email: 'hire@synthetic.test', temp_business_id: a.business.id, is_employee: true});
    const res = await h.api('POST', '/users/invite/signup', {body: {
        business_id: a.business.id, invite_code: 'wrong', email: 'hire@synthetic.test', password: h.PASSWORD, full_name: 'Mallory',
    }});
    assert.ok(!res.body || !res.body.access_token, res.text);
    assert.strictEqual((await h.knex('users').where({email: 'hire@synthetic.test'}).first()).password, null);
});

test('business signup on an existing account neither returns nor elevates it', async () => {
    const {a} = await h.seed();
    const before = await userRow(a.customer.id);
    const res = await h.api('POST', '/users/signup', {body: {data: {attributes: {email: a.customer.email, password: 'x', full_name: 'x'}}}});
    assert.ok(!res.text.includes(before.password), 'password hash returned');
    assert.ok(!res.text.includes(before.phone_number), 'personal data returned to an anonymous caller');
    const after = await userRow(a.customer.id);
    assert.deepStrictEqual([after.is_root_user, after.password], [before.is_root_user, before.password]);
});

test('email code login for a new business does not rewrite the existing account', async () => {
    const {a, b} = await h.seed();
    await h.api('POST', '/users/email-login', {body: {email: a.owner.email, business_id: b.business.id}});
    const after = await userRow(a.owner.id);
    assert.strictEqual(after.is_root_user, true);
});

// ---- Invitations expire ----

const hire = {email: 'hire@synthetic.test', is_employee: true};
const inviteRow = (businessId) => h.knex('invites').where({business_id: businessId}).first();
const age = (id, days) => h.knex('invites').where({id}).update({created_at: new Date(Date.now() - days * 86400000)});
const accept = (business, code) => h.api('POST', '/users/invite/signup', {body: {business_id: business.id, invite_code: code,
    email: hire.email, password: h.PASSWORD, full_name: 'New Hire'}});

test('invite: a link works for a week and then no more, for new and existing accounts', async () => {
    const {a, b} = await h.seed();
    const join = {
        [hire.email]: (code) => accept(a.business, code),
        [b.employee.email]: (code) => h.api('POST', '/users/invite/login', {body: {business_id: a.business.id, invite_code: code,
            email: b.employee.email, password: h.PASSWORD}}),
    };
    for (const [email, use] of Object.entries(join)) {
        const res = await invite(a.owner, {...hire, email, temp_business_id: a.business.id});
        assert.strictEqual(res.status, 201, res.text);
        const {id, user_id, invite_code} = await inviteRow(a.business.id);
        for (const created_at of [new Date(Date.now() - 7.01 * 86400000), null]) {
            await h.knex('invites').where({id}).update({created_at});
            const late = await use(invite_code);
            assert.strictEqual(late.status, 400, late.text);
            assert.ok(!late.body.access_token);
            assert.strictEqual(await membership(user_id, a.business.id), undefined);
        }
        await age(id, 6.9);
        const inTime = await use(invite_code);
        assert.strictEqual(inTime.status, 200, inTime.text);
        assert.strictEqual((await membership(user_id, a.business.id)).is_employee, true);
    }
});

test('invite: somebody whose link has expired is invited again, with a new link and the new role', async () => {
    const {a} = await h.seed();
    const again = (attrs = {}) => invite(a.owner, {...hire, temp_business_id: a.business.id, ...attrs});
    await again();
    const first = await inviteRow(a.business.id);
    assert.strictEqual((await again()).status, 409, 'the first link still works');

    await age(first.id, 8);
    const mails = h.called('mail.send').length;
    const res = await again({is_employee: false, is_manager: true});
    assert.strictEqual(res.status, 201, res.text);
    const rows = await h.knex('invites').where({business_id: a.business.id});
    assert.deepStrictEqual(rows.map((row) => [row.user_id, row.is_manager, row.is_employee]), [[first.user_id, true, false]]);
    assert.notStrictEqual(rows[0].invite_code, first.invite_code);
    const [{args: [mail]}] = h.called('mail.send').slice(mails);
    assert.ok(mail.text.includes(rows[0].invite_code), mail.text);
    assert.match(mail.text, /7 days/);

    assert.strictEqual((await accept(a.business, first.invite_code)).status, 400);
    assert.strictEqual((await accept(a.business, rows[0].invite_code)).status, 200);
});

test('invite: only an owner renews the invitation of a manager as one', async () => {
    const {a} = await h.seed();
    await invite(a.owner, {...hire, is_manager: true, temp_business_id: a.business.id});
    const {id} = await inviteRow(a.business.id);
    await age(id, 8);
    assert.strictEqual((await invite(a.manager, {...hire, is_manager: true, temp_business_id: a.business.id})).status, 403);
    assert.strictEqual((await invite(a.manager, {...hire, temp_business_id: a.business.id})).status, 201);
    assert.strictEqual((await inviteRow(a.business.id)).is_manager, false);
});
