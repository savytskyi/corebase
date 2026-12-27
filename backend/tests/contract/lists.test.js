'use strict';
// Long lists: pages, order, filters and the limits on all of them.
const {test, before, after, beforeEach} = require('node:test');
const assert = require('node:assert');
const h = require('../security/harness');

let a;
before(h.start);
after(h.stop);
beforeEach(async () => {
    ({a} = await h.seed());
    // The column defaults to true.
    await h.knex('user_businesses').whereNot({user_id: a.customer.id}).update({is_customer: false});
});

const DAY = 86400000;
async function list(resource, params = {}, actor = a.manager) {
    const query = new URLSearchParams({business_id: a.business.id, ...params});
    const res = await h.api('GET', `/${resource}?${query}`, {token: actor.token});
    assert.strictEqual(res.status, 200, res.text);
    return res.body;
}
const ids = ({data}) => data.map((record) => Number(record.id));

// Every page in turn.
async function pages(resource, params) {
    const all = [];
    for (let page = 1; ; page++) {
        const body = await list(resource, {...params, page});
        assert.ok(body.data.length <= Number(params.page_size));
        all.push(...ids(body));
        if (page * params.page_size >= body.meta.total) return all;
    }
}

const addBookings = async (rows) => (await h.knex('bookings').insert(rows.map((row) => ({business_id: a.business.id,
    venue_id: a.venue.id, customer_id: a.customer.id, payment_method_type: 'cash', amount_in_cents: 100,
    start_at: new Date(Date.now() + DAY), end_at: new Date(Date.now() + DAY + 3600000), ...row}))).returning('*'));
const addItem = (booking, service, employee) => h.insert('booking_items', {business_id: a.business.id, venue_id: a.venue.id,
    booking_id: booking.id, service_id: service.id, employee_id: employee.id, duration_in_minutes: 60,
    start_at: booking.start_at, end_at: booking.end_at, cancelled_at: new Date()});
const addCustomers = async (count, fields = () => ({})) => {
    const people = await h.knex('users').insert(Array.from({length: count}, (_, i) =>
        ({full_name: `Person ${String(i).padStart(4, '0')}`, ...fields(i)}))).returning('*');
    await h.knex('user_businesses').insert(people.map(({id}) => ({user_id: id, business_id: a.business.id, is_customer: true})));
    return people;
};

test('no list is unlimited, and the size of a page has a limit', async () => {
    await addBookings(Array.from({length: 60}, () => ({})));
    await addCustomers(60);
    await h.knex('transactions').insert(Array.from({length: 60}, () => ({business_id: a.business.id, user_id: a.customer.id,
        booking_id: a.booking.id, amount_in_cents: 1, payment_method_type: 'card'})));
    for (const [resource, params] of [['bookings', {}], ['transactions', {}], ['users', {is_customer: 'true'}], ['users', {}]]) {
        const {data, meta} = await list(resource, params);
        assert.strictEqual(data.length, 50, resource);
        assert.deepStrictEqual([meta.page, meta.page_size], [1, 50]);
        assert.ok(meta.total >= 61, resource);
        for (const bad of [{page_size: 201}, {page_size: 0}, {page: 0}, {page: 'x'}]) {
            const query = new URLSearchParams({business_id: a.business.id, ...params, ...bad});
            assert.strictEqual((await h.api('GET', `/${resource}?${query}`, {token: a.manager.token})).status, 400);
        }
        assert.deepStrictEqual((await list(resource, {...params, page: 99})).data, []);
    }
});

test('the pages of rows with equal values have every row once', async () => {
    const at = new Date(Date.now() + DAY);
    await addBookings(Array.from({length: 24}, () => ({start_at: at})));
    await addCustomers(24, () => ({full_name: 'Same Name'}));
    for (const [resource, params, total] of [['bookings', {}, 25], ['bookings', {sort: 'service', order: 'asc'}, 25],
        ['users', {is_customer: 'true'}, 25]]) {
        const all = await pages(resource, {...params, page_size: 7});
        assert.strictEqual(all.length, total);
        assert.strictEqual(new Set(all).size, total);
    }
});

test('bookings are sorted before they are divided into pages', async () => {
    const other = await h.insert('venues', {business_id: a.business.id, display_name: 'Another', address1: 'x', city: 'x', country: 'US', zip: '0'});
    const [early, late] = await addBookings([
        {start_at: new Date(Date.now() - 9 * DAY), venue_id: other.id}, {start_at: new Date(Date.now() + 9 * DAY), end_at: new Date(Date.now() + 10 * DAY)}]);
    assert.deepStrictEqual(ids(await list('bookings')), [late.id, a.booking.id, early.id]);
    assert.deepStrictEqual(ids(await list('bookings', {order: 'asc', page_size: 1})), [early.id]);
    assert.deepStrictEqual(ids(await list('bookings', {sort: 'venue', order: 'asc', page_size: 1})), [early.id]);
    // Without an employee: first upwards, last downwards.
    assert.deepStrictEqual(ids(await list('bookings', {sort: 'employee', order: 'desc'})), [a.booking.id, late.id, early.id]);
    assert.strictEqual((await h.api('GET', `/bookings?business_id=${a.business.id}&sort=id;drop`, {token: a.manager.token})).status, 400);
});

test('bookings are filtered before they are divided into pages', async () => {
    const [person] = await addCustomers(1);
    const [cash, card, past] = await addBookings([{customer_id: person.id}, {payment_method_type: 'card', customer_id: person.id},
        {start_at: new Date('2020-05-06T10:00:00Z'), end_at: new Date('2020-05-06T11:00:00Z')}]);
    const service = await h.insert('services', {business_id: a.business.id, display_name: 'Trim', description: 'd', price_in_cents: 1, duration_in_minutes: 60});
    await addItem(cash, service, a.manager);
    await h.insert('transactions', {business_id: a.business.id, user_id: person.id, booking_id: card.id, amount_in_cents: 1,
        payment_method_type: 'card', stripe_cleared: true, cleared_at: new Date()});
    const found = async (params) => {
        const body = await list('bookings', {page_size: 5, ...params});
        assert.strictEqual(body.meta.total, body.data.length);
        return ids(body).sort((x, y) => x - y);
    };
    assert.deepStrictEqual(await found({payment: 'cash'}), [cash.id, past.id]);
    assert.deepStrictEqual(await found({payment: 'paid'}), [card.id]);
    assert.deepStrictEqual(await found({payment: 'waiting'}), [a.booking.id]);
    assert.deepStrictEqual(await found({customer_id: person.id}), [cash.id, card.id]);
    assert.deepStrictEqual(await found({service_id: service.id}), [cash.id]);
    assert.deepStrictEqual(await found({employee_id: a.manager.id}), [cash.id]);
    assert.deepStrictEqual(await found({employee_id: a.manager.id, customer_id: a.customer.id}), []);
    assert.deepStrictEqual(await found({start_from: '2020-05-06T00:00:00Z', end_to: '2020-05-07T00:00:00Z'}), [past.id]);
    // Together these two have everything, once.
    const {end_at: end} = await h.knex('bookings').where({id: past.id}).first();
    assert.deepStrictEqual(await found({end_to: end.toISOString()}), [past.id]);
    assert.deepStrictEqual(await found({end_from: end.toISOString()}), [a.booking.id, cash.id, card.id].sort((x, y) => x - y));
    assert.deepStrictEqual(await found({reviewable: 'true'}), [past.id]);
    await h.insert('reviews', {business_id: a.business.id, venue_id: a.venue.id, service_id: a.service.id, employee_id: a.employee.id, booking_id: past.id, customer_id: a.customer.id, rating: 5});
    assert.deepStrictEqual(await found({reviewable: 'true'}), []);
});

test('a customer pages through their own bookings only', async () => {
    const [person] = await addCustomers(1);
    await addBookings([{customer_id: person.id}, {customer_id: person.id}]);
    for (const params of [{}, {customer_id: a.customer.id}, {employee_id: a.employee.id}]) {
        const body = await list('bookings', params, a.customer);
        assert.deepStrictEqual([ids(body), body.meta.total], [[a.booking.id], 1]);
    }
});

test('customers are listed by name and can be searched', async () => {
    const [zoe, adam] = await addCustomers(2, (i) => [{full_name: 'zoe 100%', email: 'zoe@x.test'},
        {full_name: 'Adam', phone_number: '+12025550177'}][i]);
    const names = async (params) => ids(await list('users', {is_customer: 'true', ...params}));
    assert.deepStrictEqual(await names(), [a.customer.id, adam.id, zoe.id]);
    assert.deepStrictEqual(await names({page_size: 1, page: 3}), [zoe.id]);
    assert.deepStrictEqual(await names({search: 'ZOE@'}), [zoe.id]);
    assert.deepStrictEqual(await names({search: '5550177'}), [adam.id]);
    assert.deepStrictEqual(await names({search: '%'}), [zoe.id]);
    assert.deepStrictEqual(await names({search: 'nobody'}), []);
});

test('the staff of a business is always complete', async () => {
    const people = await h.knex('users').insert(Array.from({length: 60}, (_, i) => ({full_name: `E${i}`}))).returning('id');
    await h.knex('user_businesses').insert(people.map(({id}) => ({user_id: id, business_id: a.business.id, is_employee: true, is_customer: false})));
    const res = await h.api('GET', `/users?business_id=${a.business.id}&is_employee=true`);
    assert.strictEqual(res.body.data.length, 61);
});

test('transactions bring the venue of their booking, also a closed one', async () => {
    await h.knex('venues').where({id: a.venue.id}).update({timezone_name: 'Asia/Tokyo', deleted_at: new Date()});
    const {included} = (await h.api('GET', `/transactions?business_id=${a.business.id}`, {token: a.manager.token})).body;
    const booking = included.find(({type}) => type === 'booking');
    assert.strictEqual(booking.relationships.venue.data.attributes.timezone_name, 'Asia/Tokyo');
    assert.ok(included.some(({type, id}) => type === 'venue' && id === a.venue.id));
});

test('transactions come with the latest first', async () => {
    const add = (days) => h.insert('transactions', {business_id: a.business.id, user_id: a.customer.id, booking_id: a.booking.id,
        amount_in_cents: 1, payment_method_type: 'card', created_at: new Date(Date.now() + days * DAY)});
    const [older, newer] = [await add(-3), await add(3)];
    assert.deepStrictEqual(ids(await list('transactions', {page_size: 1})), [newer.id]);
    assert.deepStrictEqual(ids(await list('transactions')), [newer.id, older.id, a.transaction.id]);
});

// ---- Choosing people for a notification ----

const filtered = async (filter) => {
    const query = {is_customer: 'true'};
    for (const [name, [condition, value]] of Object.entries(filter)) {
        query[`user_filter[${name}][condition]`] = condition;
        query[`user_filter[${name}][value]`] = value;
    }
    return ids(await list('users', query)).sort((x, y) => x - y);
};

test('customers are found by birthday', async () => {
    const [young, old, unknown] = await addCustomers(3, (i) => [{birthdate: '2001-03-04'}, {birthdate: '1960-03-04'}, {}][i]);
    for (const name of ['birthdate', 'birthday']) {
        assert.deepStrictEqual(await filtered({[name]: ['=', '2001-03-04']}), [young.id]);
        assert.deepStrictEqual(await filtered({[name]: ['<', '2001-03-04']}), [old.id]);
        assert.deepStrictEqual(await filtered({[name]: ['>', '1960-03-04']}), [young.id]);
    }
    assert.ok(!(await filtered({birthdate: ['>', '1900-01-01']})).includes(unknown.id));
    assert.deepStrictEqual(await filtered({birthdate: ['>', '1900-01-01'], bookings: ['>', '0']}), []);
});

test('a filter that is not understood is refused instead of selecting everybody', async () => {
    for (const query of ['user_filter[birthdate][condition]==&user_filter[birthdate][value]=2001-02-30',
        'user_filter[birthdate][condition]==&user_filter[birthdate][value]=x', 'user_filter[birthdate][condition]==',
        'user_filter[age][condition]==&user_filter[age][value]=1', 'user_filter[bookings][condition]=!&user_filter[bookings][value]=1',
        'user_filter[bookings][condition]==&user_filter[bookings][value]=']) {
        const res = await h.api('GET', `/users?business_id=${a.business.id}&is_customer=true&${query}`, {token: a.manager.token});
        assert.strictEqual(res.status, 400, query);
    }
});

test('visits are counted in days, without cancelled and future bookings', async () => {
    const [regular, cancelled, planned, disabled] = await addCustomers(4);
    const ago = (days) => ({start_at: new Date(Date.now() - days * DAY), end_at: new Date(Date.now() - days * DAY + 3600000)});
    await addBookings([{customer_id: regular.id, ...ago(5)}, {customer_id: regular.id, ...ago(40)},
        {customer_id: cancelled.id, ...ago(5), cancelled_at: new Date()}, {customer_id: planned.id},
        {customer_id: disabled.id, ...ago(5)}]);
    await h.knex('user_businesses').where({user_id: disabled.id}).update({enabled: false});
    assert.deepStrictEqual(await filtered({last_visit: ['=', '5']}), [regular.id]);
    assert.deepStrictEqual(await filtered({first_visit: ['=', '40']}), [regular.id]);
    assert.deepStrictEqual(await filtered({last_visit: ['>', '10']}), [regular.id]);
    assert.deepStrictEqual(await filtered({last_visit: ['<', '10']}), []);
    assert.deepStrictEqual(await filtered({bookings: ['=', '0']}), [cancelled.id]);
    assert.deepStrictEqual(await filtered({spendings: ['=', '0']}), [cancelled.id]);
});

test('bookings of a day are those that start on it at their own venue', async () => {
    const venue = (zone) => h.insert('venues', {business_id: a.business.id, display_name: `Venue ${zone}`, address1: '1', city: 'C',
        country: 'US', zip: '0', timezone_name: zone});
    const [tokyo, york, unknown] = [await venue('Asia/Tokyo'), await venue('America/New_York'), await venue(null)];
    const at = ({id}, start) => ({venue_id: id, start_at: new Date(start), end_at: new Date(Date.parse(start) + 3600000)});
    // 10 March 2030 has only 23 hours in New York.
    const rows = await addBookings([
        at(tokyo, '2030-03-09T14:59:00Z'), at(tokyo, '2030-03-09T15:00:00Z'), at(tokyo, '2030-03-10T14:30:00Z'), at(tokyo, '2030-03-10T15:00:00Z'),
        at(york, '2030-03-10T04:59:00Z'), at(york, '2030-03-10T05:00:00Z'), at(york, '2030-03-11T03:30:00Z'), at(york, '2030-03-11T04:00:00Z'),
        at(unknown, '2030-03-10T00:00:00Z'), at(unknown, '2030-03-11T00:00:00Z'),
    ]);
    const expected = [1, 2, 5, 6, 8].map((i) => rows[i].id);
    const sorted = async (params) => ids(await list('bookings', params)).sort((x, y) => x - y);
    assert.deepStrictEqual(await sorted({date: '2030-03-10'}), expected);
    assert.deepStrictEqual(await sorted({date: '2030-03-10', venue_id: york.id}), [rows[5].id, rows[6].id]);
    // Also at a venue that is gone.
    await h.knex('venues').where({id: tokyo.id}).update({deleted_at: new Date()});
    assert.deepStrictEqual(await sorted({date: '2030-03-10'}), expected);
    for (const date of ['2030-02-30', '10.03.2030', 'today', '']) {
        const res = await h.api('GET', `/bookings?business_id=${a.business.id}&date=${date}`, {token: a.manager.token});
        assert.strictEqual(res.status, 400, date);
    }
});
