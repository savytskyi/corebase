'use strict';
// Who may use an account: proof of an email address or phone number, one identity per
// address whatever its case, passwords and sessions, and answers that do not tell a
// stranger whether an account exists.
const test = require('node:test');
const assert = require('node:assert');
const h = require('./harness');
const {CODE, fakePhone} = require('../fake_phone');

process.env.GOOGLE_CLIENT_IDS = 'test-google-client';

test.before(h.start);
test.beforeEach(h.reset);
test.after(h.stop);

const STRONG = 'attackers-choice-1';
const attrs = (attributes) => ({data: {attributes}});
const post = (url, body, token) => h.api('POST', url, {body, token});
const signup = (attributes) => post('/users/signup', attrs({full_name: 'Some Person', phone_number: '+14155550100', password: STRONG, ...attributes}));
const login = (username, password) => post('/users/login', {username, password});
const emailLogin = (email, extra = {}) => post('/users/email-login', {email, ...extra});
const confirm = (email, code, extra = {}, token) => post('/users/email-confirmation', {email, one_time_password: code, ...extra}, token);
// Passes the security check, reads the text message and types its code.
async function phoneLogin(phone, extra = {}, token) {
    const [suffix, body] = [token ? '-auth' : '', {phone_number: phone, ...extra}];
    await post(`/users/phone-login${suffix}`, {...body, turnstile_token: fakePhone(h).pass()}, token);
    return post(`/users/phone-verification${suffix}`, {...body, verification_code: CODE, request_new_token: true}, token);
}
const row = (id) => h.knex('users').where({id}).first();
const signedIn = (res) => Boolean(res.body && res.body.access_token);
const works = async (token) => (await h.api('GET', '/users/me', {token})).status === 200;
const me = async (token) => (await h.api('GET', '/users/me', {token})).body.data.id;

// What the owner of a mailbox received last: a sign-in code or the code in a link.
function mailed(address) {
    const mail = h.called('mail.send').map((c) => c.args[0]).filter((m) => m.to.toLowerCase() === address.toLowerCase()).pop();
    assert.ok(mail, `nothing was sent to ${address}`);
    const match = mail.text.match(/\/signup\/code\/[^/]+\/(\w+)/) || mail.text.match(/Code:\s*(\w+)/);
    return match[1];
}

function google(email, subject = 'g-victim') {
    h.on('fetch', async (url) => ({ok: true, status: 200, json: async () => (url.includes('tokeninfo')
        ? {aud: 'test-google-client', sub: subject, email, email_verified: 'true'} : {})}));
    return post('/users/google-login', {user: {}, google_auth_headers: {Authorization: 'Bearer good'}});
}

// ---- Pre-hijacking ----

test('signup: the password does nothing until the address is confirmed', async () => {
    const res = await signup({email: 'victim@synthetic.test'});
    assert.strictEqual(res.status, 200, res.text);
    assert.ok(!signedIn(await login('victim@synthetic.test', STRONG)), 'signed in without confirming the address');

    const confirmed = await confirm('victim@synthetic.test', mailed('victim@synthetic.test'), {password: STRONG});
    assert.ok(signedIn(confirmed), confirmed.text);
    assert.ok(signedIn(await login('victim@synthetic.test', STRONG)), 'the confirmed password works');
});

test('signup: a stranger\'s password does not survive the owner signing in with a code', async () => {
    const {business} = await h.seed().then((w) => w.a);
    await signup({email: 'victim@synthetic.test'});
    await emailLogin('victim@synthetic.test', {business_id: business.id});
    const victim = await confirm('victim@synthetic.test', mailed('victim@synthetic.test'), {business_id: business.id});
    assert.ok(signedIn(victim), victim.text);
    assert.ok(!signedIn(await login('victim@synthetic.test', STRONG)), 'the stranger is still able to sign in');
});

for (const [name, enter] of [
    ['emailed code', async () => { await emailLogin('victim@synthetic.test'); return confirm('victim@synthetic.test', mailed('victim@synthetic.test')); }],
    ['Google', () => google('victim@synthetic.test')],
]) {
    test(`an unconfirmed account from before the fix is reclaimed by its owner (${name})`, async () => {
        const planted = await h.createUser('victim', {is_email_verified: false});
        const victim = await enter();
        assert.ok(signedIn(victim), victim.text);
        assert.strictEqual(await me(victim.body.access_token), planted.id, 'nothing is lost');
        assert.ok(!(await works(planted.token)), 'the session opened before the proof still works');
        assert.ok(!signedIn(await login('victim@synthetic.test', h.PASSWORD)), 'the password set before the proof still works');
    });
}

test('a password account that never confirmed its address signs in after confirming it', async () => {
    const owner = await h.createUser('owner', {is_email_verified: false});
    const refused = await login(owner.email, h.PASSWORD);
    assert.deepStrictEqual([refused.status, signedIn(refused)], [403, false]);
    assert.match(refused.body.error, /confirm/i);
    assert.ok(signedIn(await confirm(owner.email, mailed(owner.email), {password: h.PASSWORD})));
    assert.ok(signedIn(await login(owner.email, h.PASSWORD)), 'the password is kept');
});

test('an unproven address on someone\'s profile does not attract its owner to that account', async () => {
    const attacker = await h.createUser('attacker', {is_phone_verified: true});
    const changed = await h.api('PATCH', `/users/${attacker.id}`, {token: attacker.token,
        body: attrs({full_name: 'A', phone_number: attacker.phone_number, email: 'victim@synthetic.test'})});
    assert.strictEqual(changed.status, 200, changed.text);

    const social = await google('victim@synthetic.test');
    assert.ok(signedIn(social), social.text);
    assert.notStrictEqual(await me(social.body.access_token), attacker.id);
    await emailLogin('victim@synthetic.test');
    const code = await confirm('victim@synthetic.test', mailed('victim@synthetic.test'));
    assert.strictEqual(await me(code.body.access_token), await me(social.body.access_token), 'one account for the owner');
    assert.strictEqual((await row(attacker.id)).email, 'victim@synthetic.test', 'the other account is not modified');
});

test('an unproven phone number does not attract its owner to someone\'s account', async () => {
    const {a} = await h.seed();
    await signup({email: 'attacker@synthetic.test', phone_number: '+14155550177'});
    const attacker = await confirm('attacker@synthetic.test', mailed('attacker@synthetic.test'), {password: STRONG});
    const attackerId = await me(attacker.body.access_token);

    const victim = await phoneLogin('+14155550177', {business_id: a.business.id});
    assert.ok(signedIn(victim), victim.text);
    assert.notStrictEqual(victim.body.user.id, attackerId);
    assert.strictEqual((await row(attackerId)).phone_number, '+14155550177', 'the other account is not modified');
    // The number now has a proven owner.
    const again = await phoneLogin('+14155550177', {business_id: a.business.id});
    assert.strictEqual(again.body.user.id, victim.body.user.id);
    const taken = await phoneLogin('+14155550177', {business_id: a.business.id}, attacker.body.access_token);
    assert.ok(taken.status >= 400, taken.text);
});

test('a code requested before the phone owner arrived does not open the account afterwards', async () => {
    const {a} = await h.seed();
    const walkIn = await h.insert('users', {full_name: 'Walk In', email: 'attacker@synthetic.test', phone_number: '+14155550178'});
    await h.knex('user_businesses').insert({user_id: walkIn.id, business_id: a.business.id, is_customer: true});
    await emailLogin('attacker@synthetic.test');
    const code = mailed('attacker@synthetic.test');
    const owner = await phoneLogin('+14155550178', {business_id: a.business.id});
    assert.strictEqual(owner.body.user.id, walkIn.id, 'a customer added by staff keeps their history');
    assert.ok(!signedIn(await confirm('attacker@synthetic.test', code)));
});

test('a customer added by staff finds their account by email', async () => {
    const {a} = await h.seed();
    await post('/users', attrs({full_name: 'Walk In', email: 'Walk@synthetic.test', temp_business_id: a.business.id, is_customer: true}), a.owner.token);
    const added = await h.knex('users').whereRaw('lower(email) = ?', ['walk@synthetic.test']).first();
    await emailLogin('walk@synthetic.test', {business_id: a.business.id});
    const res = await confirm('walk@synthetic.test', mailed('walk@synthetic.test'), {business_id: a.business.id});
    assert.strictEqual(res.body.user.id, added.id);
});

test('a signed-in person links an address by code; a taken one is refused', async () => {
    const user = await h.createUser('phoneperson', {email: null, password: null, is_email_verified: false, is_phone_verified: true});
    assert.strictEqual((await post('/users/email-login', {email: 'Mine@synthetic.test'}, user.token)).status, 200);
    const linked = await confirm('mine@synthetic.test', mailed('mine@synthetic.test'), {}, user.token);
    assert.strictEqual(linked.status, 200, linked.text);
    assert.deepStrictEqual([linked.body.user.id, linked.body.user.email, linked.body.user.is_email_verified], [user.id, 'mine@synthetic.test', true]);
    assert.ok(await works(user.token), 'the session goes on');
    await emailLogin('mine@synthetic.test');
    assert.strictEqual(await me((await confirm('mine@synthetic.test', mailed('mine@synthetic.test'))).body.access_token), user.id);

    const other = await h.createUser('other');
    await post('/users/email-login', {email: other.email}, user.token);
    const taken = await confirm(other.email, mailed(other.email), {}, user.token);
    assert.ok(taken.status >= 400 && !signedIn(taken), taken.text);
    assert.strictEqual((await row(user.id)).email, 'mine@synthetic.test');
});

test('a code proves only the address it was sent to', async () => {
    // Asked for one's own address, then the account is pointed at someone else's.
    const attacker = await h.createUser('attacker');
    await emailLogin(attacker.email);
    const own = mailed(attacker.email);
    await h.api('PATCH', `/users/${attacker.id}`, {token: attacker.token, body: attrs({email: 'victim@synthetic.test'})});
    assert.ok(!signedIn(await confirm('victim@synthetic.test', own)));
    // Asked for a new address while the account still shows the unproven one.
    await post('/users/email-login', {email: 'second@synthetic.test'}, attacker.token);
    assert.ok(!signedIn(await confirm('victim@synthetic.test', mailed('second@synthetic.test'))));
    assert.strictEqual((await row(attacker.id)).is_email_verified, false);
});

test('an invitation reaches somebody whose address a stranger signed up with', async () => {
    const {a} = await h.seed();
    await signup({email: 'hire@synthetic.test'});
    const invited = await post('/users', attrs({full_name: 'Hire', email: 'hire@synthetic.test', temp_business_id: a.business.id, is_employee: true}), a.owner.token);
    assert.strictEqual(invited.status, 201, invited.text);
    const {invite_code} = await h.knex('invites').first();
    const res = await post('/users/invite/signup', {business_id: a.business.id, invite_code, email: 'Hire@synthetic.test', password: 'my-own-password', full_name: 'New Hire'});
    assert.ok(signedIn(res), res.text);
    assert.ok(!signedIn(await login('hire@synthetic.test', STRONG)));
    assert.ok(signedIn(await login('hire@synthetic.test', 'my-own-password')));
});

test('a customer of one business who is invited by another shares nothing before accepting', async () => {
    const {a, b} = await h.seed();
    await post('/users', attrs({full_name: 'Private Name', email: 'walk@synthetic.test', phone_number: '+14155550166', temp_business_id: a.business.id, is_customer: true}), a.owner.token);
    await post('/users', attrs({email: 'walk@synthetic.test', temp_business_id: b.business.id, is_employee: true}), b.owner.token);
    const list = await h.api('GET', `/users?business_id=${b.business.id}`, {token: b.owner.token});
    assert.ok(list.text.includes('walk@synthetic.test') && !list.text.includes('+14155550166'), list.text);
});

test('deleting an account ends it on every device', async () => {
    const {a} = await h.seed();
    const other = (await login(a.customer.email, h.PASSWORD)).body.access_token;
    const res = await h.api('DELETE', `/users/${a.customer.id}`, {token: a.customer.token, headers: {business_id: String(a.business.id)}});
    assert.strictEqual(res.status, 204, res.text);
    assert.ok(!(await works(other)));
    assert.ok(!signedIn(await login(a.customer.email, h.PASSWORD)));
});

test('signing up again is the way back in and changes nothing on the account', async () => {
    const owner = await h.createUser('owner');
    await signup({email: 'owner@synthetic.test', full_name: 'Someone Else', phone_number: '+14155550111'});
    const res = await confirm('owner@synthetic.test', mailed('owner@synthetic.test'));
    assert.strictEqual(await me(res.body.access_token), owner.id);
    assert.ok(!signedIn(await login(owner.email, STRONG)));
    assert.ok(signedIn(await login(owner.email, h.PASSWORD)));
    const after = await row(owner.id);
    assert.deepStrictEqual([after.full_name, after.phone_number], [owner.full_name, owner.phone_number]);
});

// ---- Passwords and sessions ----

const changePassword = (user, password) => h.api('PATCH', `/users/${user.id}`, {token: user.token,
    body: attrs({full_name: user.full_name, email: user.email, phone_number: user.phone_number, password})});

test('password change: weak passwords are refused', async () => {
    const user = await h.createUser('person');
    for (const weak of ['', '1', '1234567', 'password', '12345678', 'aaaaaaaaaa', 'person@synthetic.test', 'x'.repeat(73)]) {
        const res = await changePassword(user, weak);
        assert.strictEqual(res.status, 400, `accepted ${JSON.stringify(weak)}`);
    }
    assert.ok(signedIn(await login(user.email, h.PASSWORD)), 'the old password is still in place');
});

test('signup and invitations refuse weak passwords too', async () => {
    const {a} = await h.seed();
    assert.ok((await signup({email: 'new@synthetic.test', password: '1234567'})).status >= 400);
    await post('/users', attrs({email: 'hire@synthetic.test', temp_business_id: a.business.id, is_employee: true}), a.owner.token);
    const {invite_code} = await h.knex('invites').first();
    const res = await post('/users/invite/signup', {business_id: a.business.id, invite_code, email: 'hire@synthetic.test', password: '1', full_name: 'New Hire'});
    assert.ok(!signedIn(res), res.text);
});

test('password change: other sessions end, the current one goes on', async () => {
    const user = await h.createUser('person');
    const other = (await login(user.email, h.PASSWORD)).body.access_token;
    assert.ok(await works(other));
    assert.strictEqual((await changePassword(user, 'a-much-better-one')).status, 200);
    assert.deepStrictEqual([await works(user.token), await works(other)], [true, false]);
    assert.ok(!signedIn(await login(user.email, h.PASSWORD)));
    assert.ok(signedIn(await login(user.email, 'a-much-better-one')));
});

test('a profile change without a new password ends no session', async () => {
    const user = await h.createUser('person');
    const other = (await login(user.email, h.PASSWORD)).body.access_token;
    const res = await h.api('PATCH', `/users/${user.id}`, {token: user.token, body: attrs({full_name: 'Renamed'})});
    assert.strictEqual(res.status, 200, res.text);
    assert.ok(await works(other));
    const after = await row(user.id);
    assert.deepStrictEqual([after.email, after.is_email_verified, after.phone_number], [user.email, true, user.phone_number]);
});

// ---- Unsolicited confirmation links ----

test('signup: a link that nobody asked for does not activate the password of whoever did', async () => {
    await signup({email: 'victim@synthetic.test'});
    const code = mailed('victim@synthetic.test');
    const opened = await confirm('victim@synthetic.test', code);
    assert.ok(!signedIn(opened), opened.text);
    assert.deepStrictEqual([opened.status, opened.body.code], [403, 'password_required']);
    assert.ok(!signedIn(await confirm('victim@synthetic.test', code, {password: 'the-victims-own-guess'})));
    assert.ok(!signedIn(await login('victim@synthetic.test', STRONG)), 'the stranger is able to sign in');
    assert.notStrictEqual((await h.knex('users').where({email: 'victim@synthetic.test'}).first()).is_email_verified, true);

    // The owner can still register, with a password of their own.
    await signup({email: 'victim@synthetic.test', password: 'the-owners-password'});
    const own = await confirm('victim@synthetic.test', mailed('victim@synthetic.test'), {password: 'the-owners-password'});
    assert.ok(signedIn(own), own.text);
    assert.ok(!signedIn(await login('victim@synthetic.test', STRONG)));
});

test('sign-in to an unconfirmed account: the link does not activate its password for somebody else', async () => {
    const planted = await h.createUser('victim', {is_email_verified: false});
    await login(planted.email, h.PASSWORD);
    assert.ok(!signedIn(await confirm(planted.email, mailed(planted.email))));
    assert.ok(!signedIn(await login(planted.email, h.PASSWORD)));
});

test('a wrong code is answered the same whether or not a password is waiting', async () => {
    await signup({email: 'pending@synthetic.test'});
    const answers = [];
    for (const email of ['pending@synthetic.test', 'nobody@synthetic.test']) {
        const res = await confirm(email, 'zzzzzz', {password: STRONG});
        answers.push(`${res.status} ${res.text}`);
    }
    assert.strictEqual(answers[0], answers[1]);
});

// ---- Recent sign-in ----

const patch = (user, attributes) => h.api('PATCH', `/users/${user.id}`, {token: user.token, body: attrs(attributes)});
const refusedAsOld = (res) => assert.deepStrictEqual([res.status, res.body?.code], [403, 'current_password_required'], res.text);

test('an old session alone changes no password, address or number, and closes no account', async () => {
    const user = await h.createUser('person');
    await h.signedInLongAgo(user);
    const before = await row(user.id);
    refusedAsOld(await patch(user, {password: 'a-much-better-one'}));
    refusedAsOld(await patch(user, {email: 'attacker@synthetic.test'}));
    refusedAsOld(await patch(user, {phone_number: '+14155550199'}));
    refusedAsOld(await patch(user, {phone_number: null}));
    refusedAsOld(await post('/users/email-login', {email: 'attacker@synthetic.test'}, user.token));
    refusedAsOld(await post('/users/phone-login-auth', {phone_number: '+14155550199'}, user.token));
    refusedAsOld(await phoneLogin('+14155550199', {}, user.token));
    refusedAsOld(await h.api('DELETE', `/users/${user.id}`, {token: user.token}));
    assert.deepStrictEqual(await row(user.id), before);
    assert.ok(await works(user.token), 'the session goes on');
});

test('an old session still changes everything else, whatever else the form sends back', async () => {
    const user = await h.createUser('person', {phone_number: '+14155550123'});
    await h.signedInLongAgo(user);
    const res = await patch(user, {full_name: 'Renamed', email: user.email.toUpperCase(), phone_number: '+1 415 555 0123', password: null});
    assert.strictEqual(res.status, 200, res.text);
    assert.strictEqual((await row(user.id)).full_name, 'Renamed');
});

test('an old session with the current password changes the password and the address', async () => {
    const user = await h.createUser('person');
    await h.signedInLongAgo(user);
    const wrong = await patch(user, {password: 'a-much-better-one', current_password: 'wrong'});
    refusedAsOld(wrong);
    const right = await patch(user, {password: 'a-much-better-one', current_password: h.PASSWORD});
    assert.strictEqual(right.status, 200, right.text);
    assert.ok(!right.text.includes('current_password'));
    assert.ok(signedIn(await login(user.email, 'a-much-better-one')));

    const linked = await post('/users/email-login', {email: 'new@synthetic.test', current_password: 'a-much-better-one'}, user.token);
    assert.strictEqual(linked.status, 200, linked.text);
    assert.strictEqual((await confirm('new@synthetic.test', mailed('new@synthetic.test'), {}, user.token)).status, 200);
    assert.strictEqual((await phoneLogin('+14155550199', {current_password: 'a-much-better-one'}, user.token)).status, 200);
});

test('an old session with the current password closes the account', async () => {
    const user = await h.createUser('person');
    await h.signedInLongAgo(user);
    const close = (current_password) => h.api('DELETE', `/users/${user.id}`, {token: user.token, body: {current_password}});
    refusedAsOld(await close('wrong'));
    assert.strictEqual((await close(h.PASSWORD)).status, 204);
    assert.ok((await row(user.id)).deleted_at);
});

test('the current password can not be guessed through a session', async () => {
    const user = await h.createUser('person');
    await h.signedInLongAgo(user);
    const statuses = [];
    for (let i = 0; i < 12; i++) statuses.push((await patch(user, {password: 'a-much-better-one', current_password: `guess${i}`})).status);
    assert.ok(statuses.includes(429), statuses.join());
});

test('recovery: signing in with an emailed code is enough to choose a new password', async () => {
    const user = await h.createUser('person');
    await emailLogin(user.email);
    const {access_token: token} = (await confirm(user.email, mailed(user.email))).body;
    assert.strictEqual((await patch({...user, token}, {password: 'a-much-better-one'})).status, 200);
    assert.ok(signedIn(await login(user.email, 'a-much-better-one')));
});

test('somebody without a password is asked to sign in again', async () => {
    const user = await h.createUser('person', {password: null});
    await h.signedInLongAgo(user);
    const res = await patch(user, {email: 'new@synthetic.test', current_password: 'anything'});
    assert.deepStrictEqual([res.status, res.body.code], [403, 'sign_in_required'], res.text);
});

test('confirming the number an account already shows needs no recent sign-in', async () => {
    const user = await h.createUser('person', {phone_number: '+14155550123'});
    await h.signedInLongAgo(user);
    assert.strictEqual((await phoneLogin('+14155550123', {}, user.token)).status, 200);
    assert.strictEqual((await row(user.id)).is_phone_verified, true);
});

// ---- One identity per address ----

test('email case: every way in leads to the same account', async () => {
    const {a} = await h.seed();
    await signup({email: ' Mixed.Case@Synthetic.TEST '});
    const first = await confirm('mixed.case@synthetic.test', mailed('mixed.case@synthetic.test'), {password: STRONG});
    assert.ok(signedIn(first), first.text);
    const id = await me(first.body.access_token);
    assert.ok(signedIn(await login('MIXED.case@synthetic.test', STRONG)));
    await emailLogin('Mixed.Case@synthetic.test', {business_id: a.business.id});
    const code = await confirm('mixed.case@Synthetic.test', mailed('mixed.case@synthetic.test'), {business_id: a.business.id});
    assert.strictEqual(await me(code.body.access_token), id);
    assert.strictEqual(await me((await google('MIXED.CASE@synthetic.test')).body.access_token), id);
    await signup({email: 'MIXED.CASE@SYNTHETIC.TEST'});
    assert.strictEqual((await h.knex('users').whereRaw('lower(email) = ?', ['mixed.case@synthetic.test'])).length, 1);
});

test('email case: invitations find the existing account', async () => {
    const {a, b} = await h.seed();
    await post('/users', attrs({email: b.employee.email.toUpperCase(), temp_business_id: a.business.id, is_employee: true}), a.owner.token);
    const invite = await h.knex('invites').where({business_id: a.business.id}).first();
    assert.strictEqual(invite.user_id, b.employee.id);
    const res = await post('/users/invite/login', {business_id: a.business.id, invite_code: invite.invite_code,
        email: b.employee.email.toUpperCase(), password: h.PASSWORD});
    assert.ok(signedIn(res), res.text);
    assert.deepStrictEqual((await h.knex('user_businesses').where({user_id: b.employee.id})).map((m) => m.business_id).sort(),
        [a.business.id, b.business.id], 'member of both businesses');
});

test('a profile neither takes a confirmed address or number nor tells that it is one', async () => {
    const [one, two] = [await h.createUser('one'), await h.createUser('two', {phone_number: '+14155550123', is_phone_verified: true})];
    const answers = [];
    for (const [email, phone_number] of [[two.email.toUpperCase(), two.phone_number], ['nobody@synthetic.test', '+14155550124']]) {
        const res = await h.api('PATCH', `/users/${one.id}`, {token: one.token, body: attrs({full_name: 'x', email, phone_number})});
        const {is_email_verified, is_phone_verified} = res.body.data?.attributes ?? {};
        answers.push([res.status, is_email_verified, is_phone_verified]);
    }
    assert.deepStrictEqual(answers, [[200, false, false], [200, false, false]]);

    // It is contact information only: the address and the number still lead to their owner.
    await h.api('PATCH', `/users/${one.id}`, {token: one.token, body: attrs({email: two.email, phone_number: two.phone_number})});
    assert.strictEqual(await me((await login(two.email, h.PASSWORD)).body.access_token), two.id);
    await emailLogin(two.email);
    assert.strictEqual(await me((await confirm(two.email, mailed(two.email))).body.access_token), two.id);
    assert.strictEqual((await phoneLogin(two.phone_number)).body.user.id, two.id);
});

test('existing duplicates: both accounts stay, and each password opens its own', async () => {
    const bcrypt = require('bcryptjs');
    const lower = await h.createUser('dup');
    const upper = await h.createUser('dup_upper', {email: 'Dup@Synthetic.test', password: bcrypt.hashSync('the-other-one', 4), email_conflict: true});
    assert.strictEqual(await me((await login('dup@synthetic.test', h.PASSWORD)).body.access_token), lower.id);
    assert.strictEqual(await me((await login('dup@synthetic.test', 'the-other-one')).body.access_token), upper.id);
    // An emailed code goes to the account whose spelling was typed.
    for (const [typed, id] of [['Dup@Synthetic.test', upper.id], ['dup@synthetic.test', lower.id]]) {
        await emailLogin(typed);
        assert.strictEqual(await me((await confirm(typed, mailed(typed))).body.access_token), id);
    }
    assert.strictEqual((await h.knex('users')).length, 2);
});

// ---- Missing phone numbers ----

test('signup without a phone number does not match people without one', async () => {
    for (const name of ['nophone1', 'nophone2']) await h.createUser(name, {phone_number: null});
    const res = await signup({email: 'new@synthetic.test', phone_number: null});
    assert.strictEqual(res.status, 200, res.text);
    assert.deepStrictEqual(h.called('mail.send').map((c) => c.args[0].to), ['new@synthetic.test']);
    assert.ok(await h.knex('users').where({email: 'new@synthetic.test'}).first());
    for (const phone_number of [undefined, '']) {
        assert.strictEqual((await signup({email: `p${phone_number}@synthetic.test`, phone_number})).status, 200);
    }
});

test('a phone number can be removed while others have none', async () => {
    await h.createUser('nophone', {phone_number: null});
    const user = await h.createUser('person');
    const res = await h.api('PATCH', `/users/${user.id}`, {token: user.token, body: attrs({full_name: 'x', email: user.email, phone_number: null})});
    assert.strictEqual(res.status, 200, res.text);
    assert.strictEqual((await row(user.id)).phone_number, null);
});

// ---- Enumeration ----

test('answers do not reveal whether an account exists', async () => {
    const {a} = await h.seed();
    const passwordless = await h.createUser('codeonly', {password: null});
    const existing = {password: a.owner.email, passwordless: passwordless.email, unknown: 'nobody@synthetic.test'};
    const B = a.business.id;
    const requests = {
        login: (email) => login(email, 'wrong-password'),
        'login without password': (email) => login(email, undefined),
        'invite login': (email) => post('/users/invite/login', {business_id: B, invite_code: 'x', email, password: 'wrong-password'}),
        'invite signup': (email) => post('/users/invite/signup', {business_id: B, invite_code: 'x', email, password: STRONG, full_name: 'Some One'}),
        'email code': (email) => emailLogin(email),
        'email code for a business': (email) => emailLogin(email, {business_id: B}),
        confirmation: (email) => confirm(email, 'zzzzzz'),
        'confirmation without code': (email) => confirm(email, undefined),
        signup: (email) => signup({email, phone_number: a.owner.phone_number}),
    };
    for (const [name, send] of Object.entries(requests)) {
        const answers = {};
        for (const [kind, email] of Object.entries(existing)) {
            const res = await send(email);
            answers[kind] = `${res.status} ${res.text.split(email).join('<email>')}`;
        }
        assert.strictEqual(new Set(Object.values(answers)).size, 1, `${name}: ${JSON.stringify(answers)}`);
        assert.ok(!Object.values(answers)[0].startsWith('500') || name === 'signup', `${name}: ${answers.unknown}`);
    }
});

test('attempts are counted per address whatever its case or spacing', async () => {
    const user = await h.createUser('person');
    const spellings = [user.email, user.email.toUpperCase(), ` ${user.email}`, `${user.email} `];
    const statuses = [];
    for (let i = 0; i < 12; i++) statuses.push((await login(spellings[i % 4], 'wrong')).status);
    assert.ok(statuses.includes(429), statuses.join());
});

test('a blocked network does not use up the attempts of an account', async () => {
    const user = await h.createUser('person');
    process.env.AUTH_ATTEMPT_IP_LIMIT = '3';
    try {
        for (let i = 0; i < 15; i++) await login(user.email, 'wrong');
    } finally {
        delete process.env.AUTH_ATTEMPT_IP_LIMIT;
    }
    assert.ok(signedIn(await login(user.email, h.PASSWORD)));
});

test('social sign-in and invitations are limited too', async () => {
    const {a} = await h.seed();
    process.env.AUTH_ATTEMPT_IP_LIMIT = '3';
    process.env.STAFF_INVITE_LIMIT = '3';
    try {
        const social = [];
        for (let i = 0; i < 5; i++) social.push((await post('/users/google-login', {user: {}, google_auth_headers: {Authorization: 'Bearer bad'}})).status);
        assert.strictEqual(social.pop(), 429);
        const invites = [];
        for (let i = 0; i < 5; i++) invites.push((await post('/users', attrs({email: `c${i}@synthetic.test`, temp_business_id: a.business.id, is_customer: true}), a.owner.token)).status);
        assert.deepStrictEqual(invites, [201, 201, 201, 429, 429]);
    } finally {
        delete process.env.AUTH_ATTEMPT_IP_LIMIT;
        delete process.env.STAFF_INVITE_LIMIT;
    }
});
