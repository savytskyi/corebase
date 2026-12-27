'use strict';
// One membership, link and Stripe customer per person, also when requests arrive at the same time.
const {test, before, after, beforeEach} = require('node:test');
const assert = require('node:assert');
const h = require('./harness');

let a;
before(h.start);
after(h.stop);
beforeEach(async () => { ({a} = await h.seed()); });

const five = (run) => Promise.all(Array.from({length: 5}, run));

test('the database refuses a second membership, link or Stripe customer', async () => {
    const business_id = a.business.id;
    const rows = {
        user_businesses: {user_id: a.customer.id, business_id},
        user_venues: {user_id: a.employee.id, venue_id: a.venue.id, business_id},
        user_services: {employee_id: a.employee.id, service_id: a.service.id, business_id},
        service_venues: {service_id: a.service.id, venue_id: a.venue.id, business_id},
        stripe_customers: {user_id: a.customer.id, business_id, stripe_customer_id: 'cus_1'},
    };
    for (const [table, row] of Object.entries(rows)) {
        if (table !== 'user_businesses') await h.knex(table).insert(row);
        await assert.rejects(h.knex(table).insert(row), {code: '23505'}, table);
    }
});

test('joining several times at once gives one membership with every role', async () => {
    const {addMembership} = require('../../models/memberships');
    const user = await h.createUser('newcomer');
    const roles = [{is_customer: true}, {is_employee: true}, {is_customer: true}, {is_manager: true}, {is_customer: true}];
    await Promise.all(roles.map((role) => addMembership({user_id: user.id, business_id: a.business.id, ...role})));
    const rows = await h.knex('user_businesses').where({user_id: user.id});
    assert.strictEqual(rows.length, 1);
    assert.deepStrictEqual([rows[0].is_customer, rows[0].is_employee, rows[0].is_manager, rows[0].is_admin, rows[0].enabled],
        [true, true, true, false, true]);
});

test('joining again does not switch a disabled membership on', async () => {
    const {addMembership} = require('../../models/memberships');
    await h.knex('user_businesses').where({user_id: a.customer.id}).update({enabled: false});
    await addMembership({user_id: a.customer.id, business_id: a.business.id, is_customer: true});
    assert.strictEqual((await h.knex('user_businesses').where({user_id: a.customer.id}).first()).enabled, false);
});

test('linking a venue to a service several times at once gives one link', async () => {
    const link = () => h.api('PATCH', `/venues/${a.venue.id}`, {token: a.manager.token, body: {data: {
        attributes: {business_id: a.business.id},
        relationships: {services: {data: [{type: 'services', id: a.service.id}, {type: 'services', id: a.service.id}]}}}}});
    const responses = await five(link);
    assert.deepStrictEqual(responses.map((r) => r.status), [200, 200, 200, 200, 200], responses.map((r) => r.text).join());
    assert.strictEqual((await h.knex('service_venues').where({venue_id: a.venue.id})).length, 1);
});

test('simultaneous requests end up with one Stripe customer', async () => {
    let created = 0;
    const byKey = new Map();
    h.on('stripe.customers.create', async (details, {idempotencyKey}) => {
        await new Promise((resolve) => setTimeout(resolve, 30));
        if (!byKey.has(idempotencyKey)) byKey.set(idempotencyKey, {id: `cus_new_${++created}`});
        return byKey.get(idempotencyKey);
    });
    const responses = await five(() => h.api('POST', '/users/create-customer-object',
        {token: a.customer.token, body: {business_id: a.business.id}}));
    assert.deepStrictEqual(responses.map((r) => r.status), [200, 200, 200, 200, 200], responses[0].text);
    assert.strictEqual(created, 1);
    assert.deepStrictEqual((await h.knex('stripe_customers')).map((r) => r.stripe_customer_id), ['cus_new_1']);
});

test('closing an account forgets its devices', async () => {
    await h.insert('device_tokens', {business_id: a.business.id, user_id: a.customer.id, platform: 'ios', token: 'mine'});
    const res = await h.api('DELETE', `/users/${a.customer.id}`, {token: a.customer.token, body: {data: {attributes: {id: a.customer.id}}}});
    assert.strictEqual(res.status, 204, res.text);
    assert.strictEqual((await h.knex('device_tokens').where({user_id: a.customer.id})).length, 0);
});
