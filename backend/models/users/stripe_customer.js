// A person's customer object on a business's connected Stripe account.
const {createHash} = require('crypto');
const knex = require('../db');
const {stripeReady} = require('../../utils/stripe_config');
const stripe = require('../../utils/stripe');
const {loadUser} = require('./records');

// Returns the user's record in the business, with stripe_customer_id where one can exist.
async function createStripeCustomer(user, businessId) {
    const record = await loadUser(user.id, businessId);
    if (!stripeReady() || (record.stripe_customer_id !== null && record.stripe_customer_id !== undefined)) {
        return record;
    }
    const business = await knex('businesses').where({id: businessId}).first();
    // Customers exist on the business's connected account only.
    if (!business?.stripe_account_id) return record;

    const details = {description: '', email: record.email, name: record.full_name, phone: record.phone_number};
    // Simultaneous requests get the same customer from Stripe. The details are part of the key
    // because Stripe refuses a known key with other parameters.
    const fingerprint = createHash('sha256').update(JSON.stringify(details)).digest('hex');
    const customer = await stripe.customers.create(details, {stripeAccount: business.stripe_account_id,
        idempotencyKey: `customer:${businessId}:${record.id}:${fingerprint}`});
    const now = new Date();
    await knex('stripe_customers').insert({
        created_at: now,
        updated_at: now,
        business_id: businessId,
        user_id: record.id,
        stripe_account_id: business.stripe_account_id,
        stripe_customer_id: customer.id,
    }).onConflict(['user_id', 'business_id']).ignore();
    // Whichever request was first decides.
    const stored = await knex('stripe_customers').where({user_id: record.id, business_id: businessId}).first();
    record.stripe_customer_id = stored.stripe_customer_id;
    return record;
}

module.exports = {createStripeCustomer};
