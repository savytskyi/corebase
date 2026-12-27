'use strict';
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const knexFactory = require('knex');

const directory = path.resolve(__dirname, '../../migrations');
const connection = {host: '127.0.0.1', port: process.env.DATABASE_PORT, user: process.env.DATABASE_USER};

async function scratch(name, run) {
    const admin = knexFactory({client: 'postgresql', connection: {...connection, database: 'postgres'}});
    await admin.raw(`drop database if exists ${name}`);
    await admin.raw(`create database ${name}`);
    const db = knexFactory({client: 'postgresql', connection: {...connection, database: name}});
    try {
        await run(db);
    } finally {
        await db.destroy();
        await admin.destroy();
    }
}

const tables = async (db) => (await db.raw(
    "select tablename from pg_tables where schemaname='public' and tablename not like 'knex%' order by 1")).rows.map((r) => r.tablename);

test('rolling back the initial migration removes everything it created', async () => {
    await scratch('rollback_check', async (db) => {
        await db.migrate.up({directory});
        const first = await tables(db);
        await db.migrate.down({directory});
        assert.deepStrictEqual(await tables(db), []);
        await db.migrate.up({directory});
        assert.deepStrictEqual(await tables(db), first);
    });
});

test('the integrity migration keeps conflicting history, protects new rows and can be rolled back', async () => {
    await scratch('integrity_check', async (db) => {
        await db.migrate.up({directory});
        await db.migrate.up({directory});
        await db.migrate.up({directory});
        // Data as the old code could leave it: a double booking, a backwards row and orphans.
        const item = (id, from, to, extra = {}) => ({id, business_id: 9, venue_id: 9, booking_id: 9, service_id: 9,
            employee_id: 1, duration_in_minutes: 60, start_at: `2030-01-01T${from}:00Z`, end_at: `2030-01-01T${to}:00Z`, ...extra});
        await db('booking_items').insert([item(1, '10:00', '11:00'), item(2, '10:30', '11:30'),
            item(3, '10:45', '11:15'), item(4, '14:00', '13:00'), item(5, '15:00', '16:00')]);
        // A cancellation that stopped half way: the booking is cancelled, its item is not.
        await db('bookings').insert({id: 8, business_id: 9, venue_id: 9, customer_id: 1, payment_method_type: 'cash',
            cancelled_at: new Date()});
        await db('booking_items').insert(item(7, '18:00', '19:00', {booking_id: 8}));

        await db.migrate.up({directory});

        assert.strictEqual((await db('booking_items')).length, 6);
        assert.ok((await db('booking_items').where({id: 7}).first()).cancelled_at);
        assert.deepStrictEqual((await db('booking_items').where({overlap_exempt: true}).orderBy('id')).map((r) => r.id), [2, 3]);
        const fresh = (from, to, employee = 1) => {
            const row = item(6, from, to, {employee_id: employee});
            return db('booking_items').insert(row);
        };
        await assert.rejects(fresh('15:30', '16:30'), /foreign key|booking_items_no_overlap/);
        // Old rows can still be cancelled.
        await db('booking_items').update({cancelled_at: new Date()});

        await db.migrate.down({directory});
        assert.ok(!('overlap_exempt' in (await db('booking_items').first())));
        await db.migrate.latest({directory});
    });
});

test('the identity migration keeps every account and separates addresses that differ by case', async () => {
    await scratch('identity_check', async (db) => {
        for (let i = 0; i < 4; i++) await db.migrate.up({directory});
        const user = (id, email, extra = {}) => ({id, email, password: `hash-${id}`, is_email_verified: true, ...extra});
        await db('users').insert([
            user(1, 'Alone@Synthetic.test'),
            user(2, 'Twice@synthetic.test'), user(3, 'twice@synthetic.test'), user(4, 'TWICE@synthetic.test', {is_email_verified: false}),
            user(5, null, {phone_number: '+14155550101'}), user(6, null),
            user(7, 'deleted_Twice@synthetic.test', {deleted_at: new Date()}),
        ]);
        await db('bearer_tokens').insert({token: 't', user_id: 4, valid_until: 2000000000});

        await db.migrate.latest({directory});

        const after = await db('users').orderBy('id');
        assert.deepStrictEqual(after.map((u) => u.email), ['alone@synthetic.test', 'Twice@synthetic.test', 'twice@synthetic.test',
            'TWICE@synthetic.test', null, null, 'deleted_Twice@synthetic.test']);
        assert.deepStrictEqual(after.map((u) => u.password), [1, 2, 3, 4, 5, 6, 7].map((id) => `hash-${id}`));
        assert.deepStrictEqual(after.filter((u) => u.email_conflict).map((u) => u.id), [3]);
        assert.strictEqual((await db('bearer_tokens')).length, 1);

        // One proven account per address from now on; unproven ones do not get in its way.
        await assert.rejects(db('users').insert(user(8, 'ALONE@synthetic.test')), /users_proven_email_unique/);
        await db('users').insert(user(8, 'alone@synthetic.test', {is_email_verified: false, phone_number: '+14155550101'}));
        await db('users').where({id: 5}).update({is_phone_verified: true});
        await assert.rejects(db('users').where({id: 8}).update({is_phone_verified: true}), /users_proven_phone_unique/);

        const identity = {directory, name: '20261225000000_identity_integrity.js'};
        await assert.rejects(db.migrate.down(identity), /unique/);
        await db('users').where({id: 8}).del();
        await db.migrate.down(identity);
        assert.ok(!('email_conflict' in (await db('users').first())));
        await db.migrate.latest({directory});
    });
});

test('the uniqueness migration merges duplicates, keeps reviews, reports everything and can be rolled back', async () => {
    await scratch('uniqueness_check', async (db) => {
        for (let i = 0; i < 6; i++) await db.migrate.up({directory});
        await db('users').insert([1, 2, 3].map((id) => ({id})));
        const business = {display_name: 'B', industry: 'x', registration_type: 'company', company_legal_name: 'x', country: 'US',
            city: 'x', zip: '0', address1: 'x', user_id: 1};
        await db('businesses').insert([{...business, id: 1, stripe_account_id: 'acct_now'}, {...business, id: 2}]);
        const venue = {display_name: 'V', address1: 'x', city: 'x', country: 'US', zip: '0'};
        await db('venues').insert([{...venue, id: 1, business_id: 1}, {...venue, id: 2, business_id: 1}]);
        await db('services').insert({id: 1, business_id: 1, display_name: 'S', description: 'd', price_in_cents: 1, duration_in_minutes: 1});
        const member = (id, user_id, roles, extra = {}) => ({id, user_id, business_id: 1, enabled: true, is_owner: false, is_admin: false,
            is_manager: false, is_employee: false, is_customer: false, ...roles, ...extra});
        await db('user_businesses').insert([member(1, 1, {is_customer: true}), member(2, 1, {is_employee: true}),
            // A role that was switched off must not come back.
            member(3, 1, {is_owner: true}, {enabled: false}), member(4, 2, {is_customer: true}),
            member(5, 1, {is_customer: true}, {business_id: 2})]);
        await db('user_venues').insert([{id: 1, user_id: 1, venue_id: 1, business_id: 2}, {id: 2, user_id: 1, venue_id: 1, business_id: 1},
            {id: 3, user_id: 1, venue_id: 2, business_id: 1}]);
        await db('user_services').insert([1, 2].map((id) => ({id, employee_id: 1, service_id: 1, business_id: 1})));
        await db('service_venues').insert([1, 2].map((id) => ({id, service_id: 1, venue_id: 1, business_id: 1})));
        await db('stripe_customers').insert([
            {id: 1, user_id: 1, business_id: 1, stripe_customer_id: 'cus_old', stripe_account_id: 'acct_before'},
            {id: 2, user_id: 1, business_id: 1, stripe_customer_id: 'cus_empty', stripe_account_id: 'acct_now'},
            {id: 3, user_id: 1, business_id: 1, stripe_customer_id: 'cus_cards', stripe_account_id: 'acct_now'}]);
        await db('payment_methods').insert({user_id: 1, business_id: 1, last_digits: '4242', payment_method_type: 'card',
            stripe_payment_method_id: 'pm', stripe_customer_id: 'cus_cards'});
        await db('bookings').insert([1, 2].map((id) => ({id, business_id: 1, venue_id: 1, customer_id: 1, payment_method_type: 'cash'})));
        const review = (id, booking_id, extra) => ({id, business_id: 1, venue_id: 1, service_id: 1, employee_id: 1, customer_id: 1, booking_id, rating: 5, comments: `c${id}`, ...extra});
        await db('reviews').insert([review(1, 1, {deleted_at: new Date()}), review(2, 1), review(3, 1), review(4, 2, {rating: 9})]);
        await db('transactions').insert([1, 2].map((id) => ({id, business_id: 1, user_id: 1, booking_id: 1, amount_in_cents: 5, payment_method_type: 'cash'})));
        const watched = ['user_businesses', 'user_venues', 'user_services', 'service_venues', 'stripe_customers', 'transactions'];
        const snapshot = async () => Object.fromEntries(await Promise.all(watched.map(async (t) => [t, await db(t).orderBy('id')])));
        const original = await snapshot();

        await db.migrate.up({directory});

        const ids = async (table) => (await db(table).orderBy('id')).map((r) => r.id);
        assert.deepStrictEqual(await ids('user_businesses'), [1, 4, 5]);
        const merged = await db('user_businesses').where({id: 1}).first();
        assert.deepStrictEqual([merged.is_customer, merged.is_employee, merged.is_owner, merged.enabled], [true, true, false, true]);
        assert.deepStrictEqual(await ids('user_venues'), [2, 3]);
        assert.deepStrictEqual(await ids('user_services'), [1]);
        assert.deepStrictEqual(await ids('service_venues'), [1]);
        assert.deepStrictEqual(await ids('stripe_customers'), [3]);
        assert.deepStrictEqual(await ids('reviews'), [1, 2, 3, 4]);
        assert.deepStrictEqual(await ids('transactions'), [1, 2]);

        const report = (await db('migration_conflicts').orderBy(['table_name', 'row_id'])).map((r) => `${r.table_name} ${r.row_id} ${r.action} ${r.kept_id}`);
        assert.deepStrictEqual(report, ['reviews 3 kept 2', 'reviews 4 kept null', 'service_venues 2 removed 1',
            'stripe_customers 1 removed 3', 'stripe_customers 2 removed 3', 'transactions 2 kept 1',
            'user_businesses 1 merged 1', 'user_businesses 2 removed 1', 'user_businesses 3 removed 1',
            'user_services 2 removed 1', 'user_venues 1 removed 2']);
        const lost = await db('migration_conflicts').where({table_name: 'stripe_customers', row_id: 1}).first();
        assert.strictEqual(lost.row_data.stripe_customer_id, 'cus_old');

        // The rules hold from now on; the reviews that break them can still be deleted.
        await assert.rejects(db('reviews').insert(review(5, 2)), /reviews_booking_unique/);
        await assert.rejects(db('reviews').insert(review(5, 7, {rating: 0})), /reviews_rating_range/);
        await db('reviews').where({id: 4}).update({deleted_at: new Date()});

        await db.migrate.down({directory});
        assert.deepStrictEqual(await snapshot(), original);
        assert.strictEqual((await tables(db)).includes('migration_conflicts'), false);
        await db.migrate.up({directory});
    });
});

test('the devices migration leaves one owner per device and gives nameless businesses a handle', async () => {
    await scratch('devices_check', async (db) => {
        const migration = '20261225030000_devices_and_handles.js';
        await db.migrate.latest({directory});
        await db.migrate.down({directory, name: migration});
        const device = (id, user_id, token) => ({id, user_id, token, business_id: 1, platform: 'ios'});
        await db('device_tokens').insert([device(1, 1, 'shared'), device(2, 2, 'shared'), device(3, 3, 'own')]);
        await db('businesses').insert([[1, ''], [2, null], [3, '-1234'], [4, 'shop']].map(([id, url_handle]) => ({id, url_handle,
            user_id: 1, display_name: 'Салон', industry: 'Spa', registration_type: 'company', company_legal_name: 'L',
            country: 'UA', city: 'c', zip: 'z', address1: 'a'})));

        await db.migrate.up({directory, name: migration});

        assert.deepStrictEqual((await db('device_tokens').orderBy('id')).map((r) => [r.id, r.user_id]), [[2, 2], [3, 3]]);
        await assert.rejects(db('device_tokens').insert(device(4, 4, 'own')), /device_tokens_token_unique/);
        const handles = (await db('businesses').orderBy('id')).map((r) => r.url_handle);
        assert.match(handles[0], /^business-\d+$/);
        assert.match(handles[1], /^business-\d+$/);
        assert.notStrictEqual(handles[0], handles[1]);
        assert.deepStrictEqual(handles.slice(2), ['-1234', 'shop']);

        await db.migrate.down({directory, name: migration});
        assert.deepStrictEqual((await db('businesses').orderBy('id')).map((r) => r.url_handle), handles);
        await db.migrate.up({directory, name: migration});
    });
});

test('the refunds migration tells cancelled payments from refunded ones, and keeps cash as it was', async () => {
    await scratch('refunds_check', async (db) => {
        const migration = {directory, name: '20261225040000_payment_refunds.js'};
        await db.migrate.latest({directory});
        await db.migrate.down(migration);
        await db('businesses').insert([null, false, true].map((is_cash_payments_available, i) => ({id: i + 1, user_id: 1,
            is_cash_payments_available, url_handle: `b${i}`, display_name: 'B', industry: 'Spa', registration_type: 'company',
            company_legal_name: 'L', country: 'US', city: 'c', zip: 'z', address1: 'a'})));
        await db('users').insert({id: 1}).onConflict('id').ignore();
        await db('venues').insert({id: 1, business_id: 1, display_name: 'V', address1: 'x', city: 'x', country: 'US', zip: '0'});
        await db('bookings').insert([[1, null], [2, 're_1'], [3, null]].map(([id, stripe_refund_id]) => ({id, stripe_refund_id,
            business_id: 1, venue_id: 1, customer_id: 1, payment_method_type: 'card'})));
        // Given up before it was charged, refunded, and refunded in the dashboard.
        await db('transactions').insert([[1, false], [2, true], [3, true]].map(([id, stripe_cleared]) => ({id, booking_id: id,
            business_id: 1, user_id: 1, amount_in_cents: 5, payment_method_type: 'card', stripe_payment_intent_id: `pi_${id}`,
            stripe_status: 'refunded', stripe_cleared})));
        const statuses = async () => (await db('transactions').orderBy('id')).map((row) => row.stripe_status);

        await db.migrate.up(migration);
        assert.deepStrictEqual(await statuses(), ['canceled', 'refunded', 'refunded']);
        assert.deepStrictEqual((await db('businesses')).map((row) => row.is_cash_payments_available), [true, true, true]);

        await db.migrate.down(migration);
        assert.deepStrictEqual(await statuses(), ['refunded', 'refunded', 'refunded']);
        assert.strictEqual(await db.schema.hasTable('payment_refunds'), false);
        await db.migrate.up(migration);
    });
});
