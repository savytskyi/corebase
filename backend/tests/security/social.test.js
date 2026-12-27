'use strict';
const test = require('node:test');
const assert = require('node:assert');
const h = require('./harness');

process.env.GOOGLE_CLIENT_IDS = 'test-google-client';
process.env.FACEBOOK_APP_ID = 'test-fb-app';
process.env.FACEBOOK_APP_SECRET = 'test-fb-secret';
process.env.APPLE_CLIENT_IDS = 'io.corebase.test';

test.before(h.start);
test.after(h.stop);

const ok = (json) => ({ok: true, status: 200, json: async () => json});
const denied = {ok: false, status: 401, json: async () => ({error: 'invalid_token'})};

// Stands in for Google, Facebook: only the tokens named here are genuine.
function providers({googleAud = 'test-google-client', facebookAppId = 'test-fb-app', email = 'attacker@synthetic.test'} = {}) {
    h.on('fetch', async (url, options) => {
        const good = url.includes('good-token') || JSON.stringify((options && options.headers) || {}).includes('good-token');
        if (!good) return denied;
        if (url.includes('tokeninfo')) return ok({aud: googleAud, sub: 'g-1', email, email_verified: 'true'});
        if (url.includes('googleapis')) return ok({id: 'g-1', sub: 'g-1', email, verified_email: true});
        if (url.includes('debug_token')) return ok({data: {is_valid: true, app_id: facebookAppId, user_id: 'f-1'}});
        if (url.includes('graph.facebook.com')) return ok({id: 'f-1', email});
        return denied;
    });
}

const google = (token, user, extra = {}) => h.api('POST', '/users/google-login', {body: {user, google_auth_headers: {Authorization: `Bearer ${token}`, ...extra}}});
const facebook = (token, user) => h.api('POST', '/users/facebook-login', {body: {user, facebook_access_token: token}});
const apple = (idToken, user, bundle = 'io.corebase.test') => h.api('POST', '/users/apple-login', {body: {user, apple_id_token: idToken, apple_access_token: 'c', bundle_id: bundle}});
const noToken = (res) => assert.ok(!res.body || !res.body.access_token, res.text);
const row = (id) => h.knex('users').where({id}).first();
const tokensFor = (id) => h.knex('bearer_tokens').where({user_id: id}).count().then((r) => Number(r[0].count));

test('social: a forged or missing provider token cannot sign in as anyone', async () => {
    const {a} = await h.seed();
    providers();
    const claim = {email: a.owner.email, google_id: 'x', facebook_id: 'x', apple_id: 'x'};
    noToken(await google('forged', claim));
    noToken(await facebook('forged', claim));
    noToken(await apple('forged', claim));
    noToken(await h.api('POST', '/users/google-login', {body: {user: claim}}));
    assert.strictEqual(await tokensFor(a.owner.id), 1);
});

test('social: a genuine token signs in only as the verified identity, not the claimed one', async () => {
    const {a} = await h.seed();
    providers();
    h.on('apple.verify', async () => ({sub: 'a-1', email: 'attacker@synthetic.test', email_verified: 'true'}));
    const claim = {email: a.owner.email, phone_number: a.owner.phone_number, id: a.owner.id};
    await google('good-token', claim);
    await facebook('good-token', claim);
    await apple('good-token', claim);
    assert.strictEqual(await tokensFor(a.owner.id), 1);
});

test('social: a token issued to another application is rejected', async () => {
    const {a} = await h.seed();
    providers({googleAud: 'someone-elses-client', facebookAppId: 'someone-elses-app', email: a.owner.email});
    h.on('apple.verify', async ({clientId}) => {
        if ([].concat(clientId).includes('com.evil.app')) return {sub: 'a-1', email: a.owner.email, email_verified: 'true'};
        throw new Error('audience mismatch');
    });
    noToken(await google('good-token', {}));
    noToken(await facebook('good-token', {}));
    noToken(await apple('good-token', {}, 'com.evil.app'));
    assert.strictEqual(await tokensFor(a.owner.id), 1);
});

test('social: caller-supplied headers are not forwarded to the provider', async () => {
    await h.seed();
    providers();
    await google('good-token', {}, {Cookie: 'x=1', 'X-Injected': '1'});
    assert.ok(!JSON.stringify(h.calls.filter((c) => c.name === 'fetch')).includes('X-Injected'));
});

test('social: verified sign-in works, links by verified email and ignores privileged fields', async () => {
    const {a} = await h.seed();
    providers({email: a.customer.email});
    const before = await row(a.customer.id);
    const res = await google('good-token', {is_app_admin: true, is_root_user: true, password: 'x', full_name: 'Renamed'});
    assert.ok(res.body.access_token, res.text);
    assert.ok(!res.text.includes('$2a$'));
    const after = await row(a.customer.id);
    assert.deepStrictEqual([after.is_root_user, after.password, after.full_name], [false, before.password, before.full_name]);
    assert.strictEqual(after.google_id, 'g-1');
});

test('social: verified sign-in creates a new customer account', async () => {
    const {a} = await h.seed();
    providers({email: 'brandnew@synthetic.test'});
    const res = await h.api('POST', '/users/facebook-login', {body: {user: {full_name: 'New Person', is_app_admin: true}, facebook_access_token: 'good-token', business_id: a.business.id}});
    assert.ok(res.body.access_token, res.text);
    const user = await h.knex('users').where({email: 'brandnew@synthetic.test'}).first();
    assert.deepStrictEqual([user.full_name, user.facebook_id], ['New Person', 'f-1']);
});

test('social: a provider identity without an email never touches another account', async () => {
    await h.seed();
    providers({email: undefined});
    const before = await h.knex('users').orderBy('id');
    await facebook('good-token', {facebook_id: 'f-1', full_name: 'Overwritten'});
    const after = await h.knex('users').whereIn('id', before.map((u) => u.id)).orderBy('id');
    assert.deepStrictEqual(after.map((u) => [u.full_name, u.facebook_id]), before.map((u) => [u.full_name, u.facebook_id]));
});
