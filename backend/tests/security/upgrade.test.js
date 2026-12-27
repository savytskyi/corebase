'use strict';
// Upgrading a database that was used as a commercial installation.
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const knexFactory = require('knex');

const directory = path.resolve(__dirname, '../../migrations');
const connection = {host: '127.0.0.1', port: process.env.DATABASE_PORT, user: process.env.DATABASE_USER};

test('the self-hosted migration drops billing data and keeps customer records', async () => {
    const admin = knexFactory({client: 'postgresql', connection: {...connection, database: 'postgres'}});
    await admin.raw('drop database if exists upgrade_check');
    await admin.raw('create database upgrade_check');
    const db = knexFactory({client: 'postgresql', connection: {...connection, database: 'upgrade_check'}});
    try {
        await db.migrate.up({directory});
        const now = new Date();
        await db('users').insert({id: 1, full_name: 'Old Admin', email: 'a@synthetic.test', is_app_admin: true});
        await db('businesses').insert({id: 1, user_id: 1, display_name: 'B', industry: 'Spa', registration_type: 'company',
            company_legal_name: 'L', country: 'US', city: 'c', zip: 'z', address1: 'a', stripe_account_id: 'acct_1',
            subscription_active: true, android_keystore_pass: 'x', android_package_name: 'com.example.shop'});
        for (const [root, pm] of [[true, 'pm_platform'], [false, 'pm_customer']]) {
            await db('payment_methods').insert({business_id: 1, user_id: 1, is_root_account: root, last_digits: '4242',
                payment_method_type: 'card', stripe_payment_method_id: pm});
            await db('stripe_customers').insert({business_id: 1, user_id: 1, is_root_account: root, stripe_customer_id: pm});
        }
        await db('transactions').insert({business_id: 1, user_id: 1, booking_id: 1, amount_in_cents: 5000,
            payment_method_type: 'card', stripe_payment_intent_id: 'pi_1', created_at: now});

        await db.migrate.latest({directory});

        assert.deepStrictEqual((await db('payment_methods')).map((r) => r.stripe_payment_method_id), ['pm_customer']);
        assert.deepStrictEqual((await db('stripe_customers')).map((r) => r.stripe_customer_id), ['pm_customer']);
        assert.strictEqual((await db('transactions').first()).stripe_payment_intent_id, 'pi_1');
        const business = await db('businesses').first();
        assert.deepStrictEqual([business.stripe_account_id, business.android_package_name], ['acct_1', 'com.example.shop']);
        for (const column of ['subscription_active', 'is_approved', 'android_keystore_pass', 'vat_number']) {
            assert.ok(!(column in business), column);
        }
        assert.ok(!('is_app_admin' in (await db('users').first())));
        for (const table of ['demo_logins', 'stripe_prices', 'transactions_subscriptions']) {
            assert.strictEqual(await db.schema.hasTable(table), false, table);
        }
    } finally {
        await db.destroy();
        await admin.destroy();
    }
});
