'use strict';
// A transaction holds one connection of the pool. Work inside it that asks the pool for another
// one waits for a transaction to finish; once every transaction does that, nothing goes on, for
// any business. harness.js also fails every suite in which such a query is made.
const {test, before, after, beforeEach} = require('node:test');
const assert = require('node:assert');
const h = require('./harness');

const {max: POOL_SIZE} = h.knex.client.pool;
const REQUESTS = POOL_SIZE * 3;
const PATIENCE_MS = 10000;
// So that a mistake fails here in seconds: requests stuck like this give up after a minute.
h.knex.client.pool.acquireTimeoutMillis = 3000;

let w;
before(h.start);
after(h.stop);
beforeEach(async () => { w = await h.seed(); });

async function within(work, what) {
    let timer;
    const late = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`${what}: no answer`)), PATIENCE_MS); });
    try {
        return await Promise.race([work, late]);
    } finally {
        clearTimeout(timer);
    }
}

const people = (...users) => ({data: users.map(({id}) => ({type: 'users', id: String(id)}))});
const staffOf = ({employee, manager}) => ({employees: people(employee), managers: people(manager)});
const save = (path, relationships) => h.api('PATCH', path, {token: w.a.manager.token,
    body: {data: {attributes: {display_name: 'Saved'}, relationships}}});
const linked = async (table, column, where) => (await h.knex(table).where(where).orderBy(column)).map((row) => row[column]);

// Sends the requests, and asks for another business's pages while they are being worked on.
async function whileOthersWork(requests) {
    const work = Promise.all(requests.map((send) => send()));
    const others = Promise.all(Array.from({length: POOL_SIZE}, async () => {
        await new Promise((resolve) => setTimeout(resolve, 20));
        const {b} = w;
        const pages = [`/businesses/${b.business.id}`, `/bookings?business_id=${b.business.id}`, `/services/${b.service.id}`];
        return Promise.all(pages.map((page) => h.api('GET', page, {token: b.owner.token})));
    }));
    for (const res of (await within(others, 'another business')).flat()) assert.strictEqual(res.status, 200, res.text);
    for (const res of await within(work, 'the requests themselves')) assert.strictEqual(res.status, 200, res.text);
}

test('the pool is smaller than the number of requests', () => {
    assert.ok(POOL_SIZE > 1 && REQUESTS > POOL_SIZE, `${REQUESTS} requests, ${POOL_SIZE} connections`);
});

test('staff links of one service, saved more often at once than there are connections', async () => {
    const {a} = w;
    await whileOthersWork(Array.from({length: REQUESTS}, () => () => save(`/services/${a.service.id}`, staffOf(a))));
    assert.deepStrictEqual(await linked('user_services', 'employee_id', {service_id: a.service.id}), [a.manager.id, a.employee.id]);
});

test('staff links of different venues, saved more often at once than there are connections', async () => {
    const {a} = w;
    const venues = await h.knex('venues').insert(Array.from({length: REQUESTS}, (_, i) => ({business_id: a.business.id,
        display_name: `Venue ${i}`, address1: 'x', city: 'x', country: 'US', zip: '0'}))).returning('id');
    await whileOthersWork(venues.map(({id}) => () => save(`/venues/${id}`, staffOf(a))));
    for (const {id} of venues) {
        assert.deepStrictEqual(await linked('user_venues', 'user_id', {venue_id: id}), [a.manager.id, a.employee.id]);
    }
});

test('only people of the business are linked, invited ones included', async () => {
    const {a, b, outsider} = w;
    const invited = await h.createUser('invited');
    await h.insert('invites', {business_id: a.business.id, user_id: invited.id, is_employee: true, invite_code: 'code'});
    const res = await save(`/services/${a.service.id}`, {employees: people(a.employee, a.employee, invited, b.employee, outsider)});
    assert.strictEqual(res.status, 200, res.text);
    assert.deepStrictEqual(await linked('user_services', 'employee_id', {service_id: a.service.id}), [a.employee.id, invited.id]);
});
