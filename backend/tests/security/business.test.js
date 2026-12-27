'use strict';
const test = require('node:test');
const assert = require('node:assert');
const {execFileSync} = require('node:child_process');
const path = require('node:path');
const h = require('./harness');

let w;
test.before(async () => { await h.start(); });
test.beforeEach(async () => {
    w = await h.seed();
    await h.knex('businesses').where({id: w.a.business.id}).update({
        display_name: 'Public Name A',
        // Not on the public allowlist: only people who run the business may see these.
        stripe_details_submitted: true, stripe_charges_enabled: true,
    });
});
test.after(h.stop);

const SECRETS = ['registration_type', 'stripe_details_submitted', 'stripe_charges_enabled'];
const get = (actor, url) => h.api('GET', url, {token: actor && actor.token});
const lacks = (res, needles) => needles.forEach((n) => assert.ok(!res.text.includes(n), `response leaks ${n}: ${res.text.slice(0, 500)}`));
const business = () => h.knex('businesses').where({id: w.a.business.id}).first();
const patch = (actor, attributes) => h.api('PATCH', `/businesses/${w.a.business.id}`, {token: actor.token, body: {data: {attributes}}});

test('public business lookups expose no sensitive fields', async () => {
    const {a, b, outsider} = w;
    for (const url of [`/businesses/${a.business.id}/main-details`, '/businesses?url_handle=biz-a', '/businesses?url_handle=biz-a&include[]=employees&include[]=venues']) {
        for (const actor of [null, outsider, b.owner]) {
            const res = await get(actor, url);
            assert.ok(res.text.includes('Public Name A'), `${url}: ${res.text.slice(0, 300)}`);
            lacks(res, [...SECRETS, a.employee.email, a.employee.phone_number, a.manager.email, '$2a$']);
        }
    }
});

test('business detail: outsiders and customers get public fields, management gets all', async () => {
    const {a, b, outsider} = w;
    for (const actor of [outsider, b.owner, a.customer, a.employee]) {
        const res = await get(actor, `/businesses/${a.business.id}?include[]=employees&include[]=managers&include[]=venues`);
        lacks(res, [...SECRETS, '$2a$']);
    }
    lacks(await get(outsider, `/businesses/${a.business.id}?include[]=employees`), [a.employee.email]);
    lacks(await get(a.customer, `/businesses/${a.business.id}?include[]=customers`), [a.owner.token]);
    for (const actor of [a.owner, a.admin]) {
        assert.ok((await get(actor, `/businesses/${a.business.id}`)).text.includes('registration_type'));
    }
});

test('business update: ownership and Stripe state are server controlled', async () => {
    const {a, b} = w;
    const before = await business();
    const res = await patch(a.owner, {
        display_name: 'Renamed', user_id: b.owner.id, stripe_account_id: 'acct_attacker',
        stripe_account_verified: true, stripe_payouts_enabled: true, id: 999,
    });
    assert.strictEqual(res.status, 200, res.text);
    const after = await business();
    assert.strictEqual(after.display_name, 'Renamed');
    for (const key of ['id', 'user_id', 'stripe_account_id', 'stripe_account_verified', 'stripe_payouts_enabled']) {
        assert.deepStrictEqual(after[key], before[key], key);
    }
    assert.ok((await patch(a.owner, {android_package_name: 'x;S.browser_fallback_url=http://evil'})).status >= 400);
});

test('business update: managers, employees, customers and others cannot', async () => {
    const {a, b} = w;
    for (const actor of [a.manager, a.employee, a.customer, b.owner]) await patch(actor, {display_name: 'Hijacked'});
    assert.strictEqual((await business()).display_name, 'Public Name A');
});

test('business create: client cannot claim another owner or Stripe account', async () => {
    const {a, outsider} = w;
    const res = await h.api('POST', '/businesses', {token: outsider.token, body: {data: {attributes: {
        display_name: 'New', url_handle: 'new-biz', industry: 'Spa', registration_type: 'company', company_legal_name: 'N', country: 'US', city: 'c', zip: 'z', address1: 'a',
        currency_code: 'usd', user_id: a.owner.id, stripe_account_id: 'acct_a',
    }}}});
    assert.strictEqual(res.status, 201, res.text);
    const created = await h.knex('businesses').where({display_name: 'New'}).first();
    assert.deepStrictEqual([created.user_id, created.stripe_account_id], [outsider.id, null]);
});

test('venue and service pages expose no staff contact details to the public', async () => {
    const {a} = w;
    await h.knex('user_venues').insert({user_id: a.employee.id, venue_id: a.venue.id, business_id: a.business.id});
    await h.knex('user_services').insert({employee_id: a.employee.id, service_id: a.service.id, business_id: a.business.id});
    for (const url of [`/venues/${a.venue.id}?include[]=employees&include[]=managers`, `/services/${a.service.id}?include[]=employees`,
        `/users?business_id=${a.business.id}&is_employee=true`, `/users/${a.employee.id}`]) {
        const res = await h.api('GET', url, {headers: {business_id: String(a.business.id)}});
        lacks(res, [a.employee.email, a.employee.phone_number, a.manager.email, '$2a$']);
    }
});

test('embed script does not execute attacker-supplied widget ids', async () => {
    const res = await get(null, `/businesses/${w.a.business.id}/script.js?widget_id=${encodeURIComponent('x");alert(document.cookie);//')}`);
    const byHandle = await get(null, '/businesses/biz-a/script.js');
    assert.equal(byHandle.status, 200);
    assert.equal(res.text, byHandle.text, 'an invalid widget id falls back to the default');
    const custom = await get(null, '/businesses/biz-a/script.js?widget_id=custom-widget');
    assert.match(custom.text, /getElementById\("custom-widget"\)/);
});


// ---- URL handles ----

const HANDLE = /^[a-z0-9][a-z0-9_-]*$/;
const found = (display_name, extra = {}) => h.api('POST', '/businesses', {token: w.outsider.token, body: {data: {attributes: {
    display_name, industry: 'Spa', registration_type: 'company', company_legal_name: 'N', country: 'US', city: 'c', zip: 'z', address1: 'a', ...extra}}}});
const handleOf = (res) => {
    assert.strictEqual(res.status, 201, res.text);
    return res.body.data.attributes.url_handle;
};

test('url handle: every name gets one that is valid, unique and opens the business', async () => {
    const names = ['Салон краси', 'Перукарня', '美容院', 'ヘアサロン', '미용실', 'صالون', 'מספרה', 'ร้านเสริมสวย', '💈', '!!!', 'Салон краси'];
    const handles = [];
    for (const name of names) {
        const res = await found(name);
        const handle = handleOf(res);
        assert.match(handle, HANDLE, name);
        const page = await get(null, `/businesses?url_handle=${encodeURIComponent(handle)}`);
        assert.deepStrictEqual(page.body.data.map(({id}) => id), [res.body.data.id], name);
        const script = await get(null, `/businesses/${handle}/script.js`);
        assert.ok(script.text.includes(`/customer/${handle}/`), name);
        handles.push(handle);
    }
    assert.strictEqual(new Set(handles).size, names.length, handles.join());
});

test('url handle: what can be read of the name is kept', async () => {
    for (const [name, handle] of [['Joe\'s Barber Shop', 'joesbarbershop'], ['Café Zoë', 'cafezoe'], ['Салон Bella 2', 'bella2']]) {
        assert.strictEqual(handleOf(await found(name)), handle);
    }
    assert.match(handleOf(await found('Joe\'s Barber Shop')), /^joesbarbershop-\d+$/);
    assert.match(handleOf(await found('x'.repeat(255))), HANDLE);
    assert.match(handleOf(await found('x'.repeat(255))), HANDLE);
});

test('url handle: a name of digits is not taken for the id of another business', async () => {
    const {a} = w;
    const handle = handleOf(await found(String(a.business.id)));
    assert.match(handle, HANDLE);
    const script = await get(null, `/businesses/${handle}/script.js`);
    assert.ok(script.text.includes(`/customer/${handle}/`), script.text.slice(0, 200));
});

test('url handle: numeric aliases are rejected while existing business-ID snippets still resolve', async () => {
    const {a, b} = w;
    const update = (handle) => h.api('PATCH', `/businesses/${b.business.id}`, {
        token: b.owner.token, body: {data: {attributes: {url_handle: handle}}},
    });
    for (const handle of ['1', '01', '1e0', '0x1', '0b1', '0o1']) {
        const response = await update(handle);
        assert.equal(response.status, 400, response.text);
        assert.match(response.body.error, /numeric business ID/);
    }
    await h.knex('businesses').where({id: b.business.id}).update({url_handle: String(a.business.id)});
    const byId = (id) => h.api('GET', `/businesses/${id}/script.js`);
    assert.match((await byId(a.business.id)).text, /customer\/biz-a\/home/);
    assert.match((await byId(b.business.id)).text, /customer\/1\/home/);
    const report = execFileSync(process.execPath, [path.join(__dirname, '../../scripts/find-ambiguous-handles.js')],
        {encoding: 'utf8'});
    assert.deepStrictEqual(JSON.parse(report), {
        business_id: b.business.id, url_handle: '1', numeric_id: a.business.id, widget_business_id: a.business.id,
    });
    assert.equal((await update(String(a.business.id))).status, 200, 'a legacy unchanged handle can be resubmitted');
    assert.equal((await update('1-studio')).status, 200);
    assert.match((await h.api('GET', '/businesses/1-studio/script.js')).text, /customer\/1-studio\/home/);
});

test('url handle: businesses of the same name founded at the same moment all get one', async () => {
    for (const name of ['Same Name', 'Салон']) {
        const handles = (await Promise.all(Array.from({length: 8}, () => found(name)))).map(handleOf);
        assert.strictEqual(new Set(handles).size, 8, handles.join());
    }
});

test('url handle: stays the same whatever else changes', async () => {
    const res = await found('Салон краси');
    const handle = handleOf(res);
    for (const changes of [{display_name: 'Інша назва'}, {display_name: 'New Name', url_handle: handle}, {url_handle: null}]) {
        const saved = await h.api('PATCH', `/businesses/${res.body.data.id}`, {token: w.outsider.token, body: {data: {attributes: changes}}});
        assert.strictEqual(saved.status, 200, saved.text);
        assert.strictEqual(saved.body.data.attributes.url_handle, handle);
    }
});
