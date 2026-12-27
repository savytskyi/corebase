// Removes the commercial SaaS data model: Corebase subscriptions, platform billing,
// approval, the global admin, demo logins and mobile app provisioning.
//
// DESTRUCTIVE on an existing installation. Read docs/database.md#migrations and take a backup
// first. Customer bookings, payment methods, payouts and transactions are kept.

const BUSINESS_COLUMNS = [
    'is_approved', 'vat_number', 'vat_number_validated',
    'subscription_active', 'subscription_active_from', 'subscription_active_until', 'local_subscription_ids',
    'is_annual_subscription', 'stripe_subscription_id', 'stripe_subscription_cancelled_on',
    'ios_bundle_id', 'android_icon_url', 'ios_icon_url', 'ios_build_url', 'android_build_url',
    'android_firebase_config_url', 'ios_firebase_config_url',
    'ios_dev_provisioning_profile_url', 'ios_adhoc_provisioning_profile_url', 'ios_prod_provisioning_profile_url',
    'ios_dev_cert_url', 'ios_prod_cert_url',
    'android_keystore_url', 'android_keystore_pass', 'android_keystore_alias', 'android_keystore_key_pass',
    'apple_siwa_service_id', 'apple_key_id', 'apple_key_url', 'apple_team_id',
    'firebase_private_key_url', 'firebase_private_key_local_name',
];

exports.up = async function (knex) {
    // Rows that belonged to the platform's own Stripe account: how businesses paid Corebase.
    await knex('payment_methods').where({is_root_account: true}).del();
    await knex('stripe_customers').where({is_root_account: true}).del();
    await knex('payout_methods').where({is_root_account: true}).del();
    for (const table of ['payment_methods', 'stripe_customers', 'payout_methods']) {
        await knex.schema.alterTable(table, (t) => t.dropColumn('is_root_account'));
    }
    await knex.schema.dropTable('transactions_subscriptions');
    await knex.schema.dropTable('stripe_prices');
    await knex.schema.dropTable('demo_logins');
    await knex.schema.alterTable('users', (t) => t.dropColumn('is_app_admin'));
    await knex.schema.alterTable('businesses', (t) => t.dropColumns(...BUSINESS_COLUMNS));
};

exports.down = async function () {
    throw new Error('This migration can not be reversed: restore the database backup taken before upgrading.');
};
