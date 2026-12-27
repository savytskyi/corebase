/**
 * @param { import("knex").Knex } knex
 * @returns { Promise<void> }
 */
exports.up = function(knex) {
  return knex.schema.createTable('businesses', (table) => {
    table.increments('id').primary();
    table.timestamps();
    table.datetime('deleted_at');
    table.integer('user_id').notNullable();
    table.string('display_name').notNullable();
    table.string('url_handle').unique();
    table.string('industry').notNullable(); // Spa, Barbershops
    // table.string('registration_type'); // company / individual / non profit
    table.enu('registration_type', ['company', 'individual', 'non_profit'], { useNative: true, enumName: 'registration_type' }).notNullable();
    table.string('company_legal_name').notNullable();
    table.string('website');
    table.string('country').notNullable();
    table.string('city').notNullable();
    table.string('zip').notNullable();
    table.string('vat_number');
    table.boolean('vat_number_validated').defaultTo(false);
    // table.string('tax_id');
    // table.boolean('stripe_tax_id_validated').defaultTo(false);

    table.string('state');
    table.string('address1').notNullable();
    table.string('address2');
    table.string('phone_number');
    table.string('email');
    table.string('instagram_url');
    table.string('facebook_url');
    table.string('linkedin_url');
    table.string('tiktok_url');
    table.string('snapchat_url');
    table.string('image_url');
    table.string('currency_symbol');
    table.string('currency_code');
    table.string('android_package_name');
    table.string('ios_bundle_id');
    table.string('android_icon_url');
    table.string('apple_siwa_service_id'); // Sign In With Apple
    table.string('apple_key_id'); // related to Sign In With Apple, but might not be used
    table.string('apple_key_url'); // related to Sign In With Apple, but might not be used
    table.string('apple_team_id'); // related to Sign In With Apple, but might not be used
    table.string('ios_icon_url');
    table.string('ios_build_url');
    table.string('android_build_url');
    table.string('android_firebase_config_url');
    table.string('ios_firebase_config_url');
    table.string('ios_dev_provisioning_profile_url');
    table.string('ios_adhoc_provisioning_profile_url');
    table.string('ios_prod_provisioning_profile_url');
    table.string('ios_dev_cert_url');
    table.string('ios_prod_cert_url');
    table.string('android_keystore_url');
    table.string('android_keystore_pass');
    table.string('android_keystore_alias');
    table.string('android_keystore_key_pass');
    table.string('mobile_app_color_1').defaultTo('#e81e62');
    table.string('mobile_app_color_2');
    table.string('mobile_app_color_3');
    table.string('mobile_app_color_4');
    table.text('business_description');
    table.boolean('is_approved').defaultTo(false); // assumes that all the documents were uploaded and Stripe accepted them
    table.boolean('is_cash_payments_available').defaultTo(false); // assumes that all the documents were uploaded and Stripe accepted them
    // table.string('stripe_api_key'); // Can remove
    // table.string('stripe_api_secret'); // Can remove
    table.string('stripe_account_id'); // Stripe External Account ID; Very important
    table.boolean('stripe_account_verified').defaultTo(false); // assumes that all the documents were uploaded and Stripe accepted them
    table.boolean('stripe_details_submitted').defaultTo(false);
    table.boolean('stripe_payouts_enabled').defaultTo(false);
    table.boolean('stripe_charges_enabled').defaultTo(false);
    table.boolean('stripe_card_payments_enabled').defaultTo(false);
    table.boolean('stripe_platform_payments_enabled').defaultTo(false);

    table.datetime('subscription_active_from');
    table.datetime('subscription_active_until');
    table.string('local_subscription_ids');
    table.boolean('is_annual_subscription');
    table.string('stripe_subscription_id');
    table.datetime('stripe_subscription_cancelled_on');
    table.boolean('subscription_active').defaultTo(false).notNullable();
    table.string('apple_merchant_id');
    table.string('google_merchant_id');
    table.string('firebase_private_key_url'); // used to load firebase admin (service account) config file for FCM/push
    table.string('firebase_private_key_local_name'); // used to load firebase admin (service account) config file for FCM/push
  }).createTable('venues', (table) => {
    table.increments('id').primary();
    table.timestamps();
    table.datetime('deleted_at');
    table.integer('business_id').notNullable();
    table.string('display_name').notNullable();
    table.string('legal_name');
    table.string('country').notNullable();
    table.string('state');
    table.string('city').notNullable();
    table.string('zip').notNullable();
    table.string('address1').notNullable();
    table.string('address2');
    table.string('image_url');
    table.double('latitude');
    table.double('longitude');
    table.string('timezone_name');
    table.integer('timezone_offset');
    table.boolean('is_online');

    table.string('phone_number');
    table.string('email');
    table.string('instagram_url');
    table.string('facebook_url');
    table.string('linkedin_url');
    table.string('tiktok_url');
    table.string('snapchat_url');

    // Business Hours
    table.time('monday1_start');
    table.time('monday1_end');
    table.time('monday2_start');
    table.time('monday2_end');
    table.time('monday3_start');
    table.time('monday3_end');

    table.time('tuesday1_start');
    table.time('tuesday1_end');
    table.time('tuesday2_start');
    table.time('tuesday2_end');
    table.time('tuesday3_start');
    table.time('tuesday3_end');

    table.time('wednesday1_start');
    table.time('wednesday1_end');
    table.time('wednesday2_start');
    table.time('wednesday2_end');
    table.time('wednesday3_start');
    table.time('wednesday3_end');

    table.time('thursday1_start');
    table.time('thursday1_end');
    table.time('thursday2_start');
    table.time('thursday2_end');
    table.time('thursday3_start');
    table.time('thursday3_end');

    table.time('friday1_start');
    table.time('friday1_end');
    table.time('friday2_start');
    table.time('friday2_end');
    table.time('friday3_start');
    table.time('friday3_end');

    table.time('saturday1_start');
    table.time('saturday1_end');
    table.time('saturday2_start');
    table.time('saturday2_end');
    table.time('saturday3_start');
    table.time('saturday3_end');

    table.time('sunday1_start');
    table.time('sunday1_end');
    table.time('sunday2_start');
    table.time('sunday2_end');
    table.time('sunday3_start');
    table.time('sunday3_end');

  }).createTable('users', (table) => {
    table.increments('id').primary();
    table.timestamps();
    table.datetime('deleted_at');
    table.date('birthdate');
    table.string('one_time_email_password');
    table.datetime('one_time_email_password_created_at');
    table.string('firebase_id');
    table.string('apple_id');
    table.string('facebook_id');
    table.string('google_id');
    table.string('full_name');
    table.string('email').unique();
    table.string('password');
    table.string('phone_number').unique();
    table.boolean('is_email_verified').defaultTo(false);
    table.boolean('is_phone_verified').defaultTo(false);
    table.boolean('is_app_admin').defaultTo(false);
    table.boolean('is_root_user').defaultTo(false); // we also have is_root_account, but it is used with stripe_users
    table.string('image_url');
    table.integer('gender'); // 1 male, 2 female, 3 other
    table.text('employee_short_description');
    table.text('employee_long_description');
    // table.string('stripe_customer_id');
  }).createTable('bearer_tokens', (table) => {
    table.timestamps();
    table.string('token').unique().primary();
    table.integer('valid_until').notNullable();
    table.integer('user_id').notNullable();
  }).createTable('services', (table) => {
    table.increments('id').primary();
    table.timestamps();
    table.datetime('deleted_at');
    table.integer('business_id').notNullable();
    table.string('display_name').notNullable();
    table.text('description').notNullable();
    table.integer('price_in_cents');
    table.integer('duration_in_minutes').defaultTo(60);
    table.string('image_url');
  }).createTable('service_venues', (table) => {
    table.increments('id').primary();
    table.timestamps();
    table.integer('business_id').notNullable();
    table.integer('service_id').notNullable();
    table.integer('venue_id').notNullable();
    table.boolean('enabled').notNullable().defaultTo(true);

  }).createTable('invites', (table) => {
    table.increments('id').primary();
    table.timestamps();
    table.integer('business_id').notNullable();
    table.integer('user_id').notNullable();
    table.string('invite_code').unique();
    table.boolean('invite_accepted').defaultTo(false);
    table.boolean('is_admin').notNullable().defaultTo(false);
    table.boolean('is_manager').notNullable().defaultTo(false);
    table.boolean('is_employee').notNullable().defaultTo(false);
    table.boolean('is_customer').notNullable().defaultTo(true);
  }).createTable('user_businesses', (table) => {
    table.increments('id').primary();
    table.timestamps();
    table.integer('business_id').notNullable();
    table.integer('user_id').notNullable();
    table.boolean('enabled').notNullable().defaultTo(true);
    table.boolean('is_owner').notNullable().defaultTo(false);
    table.boolean('is_admin').notNullable().defaultTo(false);
    table.boolean('is_manager').notNullable().defaultTo(false);
    table.boolean('is_employee').notNullable().defaultTo(false);
    table.boolean('is_customer').notNullable().defaultTo(true);
  }).createTable('user_venues', (table) => {
    table.increments('id').primary();
    table.timestamps();
    table.integer('business_id').notNullable();
    table.integer('user_id').notNullable();
    table.integer('venue_id').notNullable();
    table.boolean('enabled').notNullable().defaultTo(true);
  }).createTable('user_services', (table) => {
    table.increments('id').primary();
    table.timestamps();
    table.integer('business_id').notNullable();
    table.integer('employee_id').notNullable();
    table.integer('service_id').notNullable();
    table.boolean('enabled').notNullable().defaultTo(true);
  }).createTable('employee_schedules', (table) => {
    table.increments('id').primary();
    table.timestamps();
    table.datetime('deleted_at');
    table.integer('business_id').notNullable();
    table.integer('employee_id').notNullable();
    table.integer('service_id');
    table.integer('venue_id').notNullable();

    table.time('monday1_start');
    table.time('monday1_end');
    table.time('monday2_start');
    table.time('monday2_end');
    table.time('monday3_start');
    table.time('monday3_end');

    table.time('tuesday1_start');
    table.time('tuesday1_end');
    table.time('tuesday2_start');
    table.time('tuesday2_end');
    table.time('tuesday3_start');
    table.time('tuesday3_end');

    table.time('wednesday1_start');
    table.time('wednesday1_end');
    table.time('wednesday2_start');
    table.time('wednesday2_end');
    table.time('wednesday3_start');
    table.time('wednesday3_end');

    table.time('thursday1_start');
    table.time('thursday1_end');
    table.time('thursday2_start');
    table.time('thursday2_end');
    table.time('thursday3_start');
    table.time('thursday3_end');

    table.time('friday1_start');
    table.time('friday1_end');
    table.time('friday2_start');
    table.time('friday2_end');
    table.time('friday3_start');
    table.time('friday3_end');

    table.time('saturday1_start');
    table.time('saturday1_end');
    table.time('saturday2_start');
    table.time('saturday2_end');
    table.time('saturday3_start');
    table.time('saturday3_end');

    table.time('sunday1_start');
    table.time('sunday1_end');
    table.time('sunday2_start');
    table.time('sunday2_end');
    table.time('sunday3_start');
    table.time('sunday3_end');

  }).createTable('bookings', (table) => {
    table.increments('id').primary();
    table.timestamps();
    table.datetime('deleted_at');
    table.integer('business_id').notNullable();
    table.integer('venue_id').notNullable();
    table.integer('customer_id').notNullable();
    table.integer('amount_in_cents');
    table.string('color_code');
    table.integer('state'); // pending (0), confirmed (1), cancelled (2),  arrived (3) completed (4), noshow(5)
    table.string('comments');
    table.integer('transaction_id'); // Transaction ID in the local DB
    table.integer('payment_method_id'); // Payment ID in local DB
    // table.string('payment_method_type'); // Payment type (e.g. Cash, Card, Apple Pay)
    table.enu('payment_method_type', ['cash', 'card', 'apple_pay', 'google_pay'], { useNative: true, enumName: 'payment_method_type' }).notNullable();
    table.string('stripe_payment_method_id'); // Payment Method Stripe ID
    table.string('stripe_refund_id'); // Payment Method Stripe ID

    // table.string('stripe_payment_intent_id'); // Payment Intent Stripe ID
    table.datetime('start_at');
    table.datetime('end_at');
    table.datetime('cancelled_at');
    table.integer('cancelled_by_user_id');
  }).createTable('booking_items', (table) => {
    table.increments('id').primary();
    table.timestamps();
    table.datetime('deleted_at');
    table.integer('business_id').notNullable();
    table.integer('venue_id').notNullable();
    table.integer('booking_id').notNullable();
    table.integer('service_id').notNullable();
    table.integer('employee_id').notNullable();
    table.integer('duration_in_minutes').notNullable();
    table.string('comments');
    table.datetime('start_at');
    table.datetime('end_at');
    table.datetime('cancelled_at');
    table.integer('cancelled_by_user_id');

  }).createTable('reviews', (table) => {
    table.increments('id').primary();
    table.timestamps();
    table.datetime('deleted_at');
    table.integer('business_id').notNullable();
    table.integer('venue_id').notNullable();
    table.integer('service_id').notNullable();
    table.integer('booking_id').notNullable();
    table.integer('employee_id').notNullable();
    table.integer('customer_id').notNullable();
    table.string('comments');
    table.integer('rating').defaultTo(5);
  }).createTable('device_tokens', (table) => {
    table.increments('id').primary();
    table.timestamps();
    table.integer('user_id');
    table.integer('business_id').notNullable();
    table.enu('platform', ['ios', 'android', 'web'], { useNative: true, enumName: 'platform' }).notNullable();
    table.string('token').notNullable();
  }).createTable('notifications', (table) => {
    table.increments('id').primary();
    table.timestamps();
    table.integer('user_id').notNullable();
    table.integer('business_id').notNullable();
    table.integer('contact_user_id'); // open chat with X
    table.integer('related_user_id'); // open details about employee X
    table.integer('related_service_id');
    table.integer('related_venue_id');
    table.string('user_ids').notNullable();
    table.string('push_title');
    table.string('push_message');
    table.string('email_subject');
    table.text('email_body');
    table.string('sms_body');
    table.boolean('is_push').defaultTo(false);
    table.boolean('is_email').defaultTo(false);
    table.boolean('is_sms').defaultTo(false);
    table.integer('push_success').defaultTo(0);
    table.integer('push_errors').defaultTo(0);
    table.integer('email_success').defaultTo(0);
    table.integer('email_errors').defaultTo(0);
    table.integer('sms_success').defaultTo(0);
    table.integer('sms_errors').defaultTo(0);
  }).createTable('notification_users', (table) => {
    table.increments('id').primary();
    table.timestamps();
    table.integer('notification_id').notNullable();
    table.integer('user_id').notNullable();
    table.integer('business_id').notNullable();
    table.integer('status').notNullable().defaultTo(0);
    table.string('error');
    table.boolean('is_sent').notNullable().defaultTo(false);
    table.boolean('is_received').notNullable().defaultTo(false);
    table.boolean('is_failed').notNullable().defaultTo(false);
    table.boolean('is_read').notNullable().defaultTo(false); // is opened?
    table.datetime('mobile_app_read_at');
    table.datetime('push_opened_at'); // TODO: add
    table.datetime('email_open_at'); // TODO: add
    table.datetime('sms_open_at');
  }).createTable('message_rooms', (table) => {
    table.increments('id').primary();
    table.timestamps();
    table.integer('user_id').notNullable();
    table.integer('business_id').notNullable();
    table.string('title');
    table.string('description');
  }).createTable('room_users', (table) => {
    table.increments('id').primary();
    table.timestamps();
    table.integer('room_id').notNullable();
    table.integer('user_id').notNullable();
    table.integer('business_id').notNullable();
    table.integer('status').notNullable().defaultTo(0);
    table.integer('last_seen_message_id').notNullable().defaultTo(0);
  }).createTable('messages', (table) => {
    table.increments('id').primary();
    table.timestamps();
    table.integer('user_id').notNullable();
    table.integer('business_id').notNullable();
    table.integer('room_id').notNullable();
    table.integer('status').notNullable().defaultTo(0); // 0 - sent; 1 - delivered; 2 - read?
    table.text('message_body').notNullable();
  }).createTable('stripe_customers', (table) => {
    table.increments('id').primary();
    table.timestamps();
    table.integer('business_id').notNullable();
    table.integer('user_id').notNullable();
    table.boolean('is_root_account').notNullable().defaultTo(true); // used to distinguish whether it is Business's Payment emthods or regular user's
    table.string('stripe_account_id');
    table.string('stripe_customer_id').notNullable();
  }).createTable('payment_methods', (table) => {
    table.increments('id').primary();
    table.timestamps();
    table.datetime('deleted_at');
    table.integer('business_id').notNullable();
    table.integer('user_id').notNullable();
    table.boolean('is_root_account').notNullable().defaultTo(false); // user to distinguish between Root Stripe Account and Connected Stripe Accounts
    table.string('stripe_payment_method_id');
    table.string('last_digits').notNullable();
    // table.string('payment_method_type').notNullable();
    table.enu('payment_method_type', ['cash', 'card', 'apple_pay', 'google_pay'], { useNative: true, enumName: 'payment_method_type', existingType: true, }).notNullable();
    table.string('stripe_customer_id');
    table.boolean('is_stripe_default').defaultTo(false);
  }).createTable('payout_methods', (table) => {
    table.increments('id').primary();
    table.timestamps();
    table.datetime('deleted_at');
    table.integer('business_id').notNullable();
    table.integer('user_id').notNullable();
    table.boolean('is_root_account').notNullable().defaultTo(false); // user to distinguish between Root Stripe Account and Connected Stripe Accounts
    table.boolean('is_stripe_default').defaultTo(false);
    table.string('stripe_payout_method_token');
    table.string('stripe_external_account_id');
    table.string('last_digits').notNullable();
    table.string('account_holder_name').notNullable();
    table.string('account_holder_type').notNullable();
    table.string('country').notNullable();
    table.string('currency').notNullable();
    table.string('payment_method_type').notNullable();
    table.string('stripe_customer_id');
  }).createTable('transactions', (table) => {
    table.increments('id').primary();
    table.timestamps();
    table.datetime('deleted_at');
    table.integer('business_id').notNullable();
    table.integer('user_id').notNullable();
    table.integer('booking_id').notNullable();
    table.integer('payment_method_id'); // in our own database
    table.integer('amount_in_cents');
    table.string('stripe_status');
    table.string('stripe_payment_intent_id');
    table.string('stripe_payment_method_id');
    table.string('stripe_receipt_url');
    table.string('stripe_charge_id');
    table.boolean('stripe_cleared').defaultTo(false);
    table.datetime('cleared_at');
    // table.string('payment_method_type').notNullable(); // Cash, Card, Apple Pay, GooglePay
    table.enu('payment_method_type', ['cash', 'card', 'apple_pay', 'google_pay'], { useNative: true, enumName: 'payment_method_type', existingType: true, }).notNullable();
  }).createTable('transactions_subscriptions', (table) => {
    table.increments('id').primary();
    table.timestamps();
    table.integer('business_id').notNullable();
    table.integer('user_id').notNullable();
    table.integer('payment_method_id'); // in our own database
    // table.string('selected_tier_name'); // in our own database
    // table.integer('max_employees_per_tier'); // small / medium, large / infinite
    table.integer('amount_in_cents');
    table.string('stripe_status');
    table.string('stripe_subscription_id');
    table.string('stripe_payment_method_id');
    table.string('stripe_receipt_url');
    table.boolean('stripe_cleared').defaultTo(false);
    table.datetime('cleared_at');
    table.datetime('first_payment_at');
    table.datetime('last_payment_at');
    table.datetime('next_payment_at');
    table.string('local_stripe_price_ids'); // in our own database
    table.string('stripe_price_ids'); // string IDs of stripe price (can be annual or monthly)
    table.string('stripe_product_ids'); // string IDs of struipe product (it contains multiple prices)
    table.boolean('is_annual').defaultTo(false);
    // table.string('payment_method_type');
    table.enu('payment_method_type', ['cash', 'card', 'apple_pay', 'google_pay'], { useNative: true, enumName: 'payment_method_type', existingType: true, }).notNullable();
  }).createTable('stripe_prices', (table) => {
    table.increments('id').primary();
    table.timestamps();
    table.string('local_id_monthly').notNullable();
    table.string('local_id_annual').notNullable();
    table.string('display_name');
    table.text('desc');
    // table.integer('per_seat_price_in_cents_monthly');
    // table.integer('per_seat_price_in_cents_annual');
    table.integer('percentage_lvl_1');
    table.integer('percentage_lvl_2');
    table.integer('percentage_lvl_3');
    table.integer('max_revenue_lvl_1');
    table.integer('max_revenue_lvl_2');
    table.integer('max_revenue_lvl_3');
    table.integer('flat_fee_monthly');
    table.integer('flat_fee_annual');
    // table.integer('price_in_cents_monthly_small');
    // table.integer('price_in_cents_annual_small');
    // table.integer('price_in_cents_monthly_medium');
    // table.integer('price_in_cents_annual_medium');
    // table.integer('price_in_cents_monthly_large');
    // table.integer('price_in_cents_annual_large');
    // table.integer('price_in_cents_monthly_xl');
    // table.integer('price_in_cents_annual_xl');
    // table.integer('price_in_cents_monthly_xxl');
    // table.integer('price_in_cents_annual_xxl');
    // table.integer('price_in_cents_monthly_infinite');
    // table.integer('price_in_cents_annual_infinite');
    // table.integer('small_package_max_seats');
    // table.integer('medium_package_max_seats');
    // table.integer('large_package_max_seats');

    table.string('stripe_product_id');
    table.string('stripe_price_id_monthly');
    table.string('stripe_price_id_annual');
  }).createTable('faqs', (table) => {
    table.increments('id').primary();
    table.timestamps();
    table.datetime('deleted_at');
    table.integer('business_id');
    table.integer('user_id');
    table.string('question').notNullable();
    table.text('answer').notNullable();
  }).createTable('legal_documents', (table) => {
    table.increments('id').primary();
    table.timestamps();
    table.datetime('deleted_at');
    table.integer('business_id');
    table.text('terms_of_service').notNullable();
    table.text('privacy_policy').notNullable();
    table.text('about_business').notNullable();
  }).createTable('images', (table) => {
    table.increments('id').primary();
    table.timestamps();
    table.datetime('deleted_at');
    table.string('image_url').notNullable();
    table.integer('business_id');
    table.integer('venue_id');
    table.integer('service_id');
    table.integer('review_id');
    table.integer('user_id');
    table.integer('uploader_id').notNullable();
  }).createTable('demo_logins', (table) => {
    table.increments('id').primary();
    table.timestamps();
    table.datetime('deleted_at');
    table.string('email').notNullable();
    table.string('password').notNullable();
    table.string('session_id').notNullable().unique();
    table.string('readable_id').notNullable();
  });
};

/**
 * Removes every table and enum type that up() created.
 * @param { import("knex").Knex } knex
 */
exports.down = async function(knex) {
  const tables = ['businesses', 'venues', 'users', 'bearer_tokens', 'services', 'service_venues', 'invites',
    'user_businesses', 'user_venues', 'user_services', 'employee_schedules', 'bookings', 'booking_items', 'reviews',
    'device_tokens', 'notifications', 'notification_users', 'message_rooms', 'room_users', 'messages',
    'stripe_customers', 'payment_methods', 'payout_methods', 'transactions', 'transactions_subscriptions',
    'stripe_prices', 'faqs', 'legal_documents', 'images', 'demo_logins'];
  for (const table of tables) {
    await knex.schema.dropTableIfExists(table);
  }
  for (const type of ['registration_type', 'payment_method_type', 'platform']) {
    await knex.raw('drop type if exists ??', [type]);
  }
};
