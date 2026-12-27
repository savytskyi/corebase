const knex = require('../db');
const {OWNERS, requireRole, requireRowRole, findRow} = require('../../utils/authz');
const {requireStripeCredentials, PaymentError} = require('../../utils/card_payments');
const stripe = require('../../utils/stripe');
const {loadUser} = require('../users/records');
const {requireRecentSignIn} = require('../users/recent_sign_in');
const {createStripeCustomer} = require('../users/stripe_customer');
const tableName = 'payout_methods';

async function getAll(user, businessId) {
    await requireRole(user, businessId, OWNERS);
    return knex(tableName).where({business_id: businessId, user_id: user.id}).orderBy('id');
}

function getById(id, user) {
    return requireRowRole(user, tableName, id, OWNERS);
}

// `proof` tells who is asking (see users/recent_sign_in.js): a session that was stolen, or left
// open, must not be able to send the money of the business somewhere else.
async function create(attributes, user, proof) {
    const {business_id: businessId, stripe_payout_method_token: tokenId} = attributes;
    await requireRole(user, businessId, OWNERS);
    await requireRecentSignIn(user, proof);
    // Payout accounts live on the business's connected account, so it needs one.
    const business = await findRow('businesses', businessId);
    requireStripeCredentials(business);
    const account = {stripeAccount: business.stripe_account_id};

    let lastDigits = attributes.last_digits;
    if (lastDigits === null || lastDigits === undefined) {
        const token = await stripe.tokens.retrieve(tokenId, account);
        lastDigits = token?.card?.last4 ?? token?.sepa_debit?.last4 ?? token?.bank_account?.last4;
        if (!lastDigits) throw new PaymentError('This payout account can not be used');
    }

    let holder = await loadUser(user.id, businessId);
    if (!holder.stripe_customer_id) holder = await createStripeCustomer(holder, businessId);
    const external = await stripe.accounts.createExternalAccount(business.stripe_account_id, {external_account: tokenId}, account);

    const now = new Date();
    const [method] = await knex(tableName).insert({...attributes, last_digits: lastDigits, user_id: user.id,
        stripe_external_account_id: external.id, stripe_customer_id: holder.stripe_customer_id,
        created_at: now, updated_at: now}).returning('*');
    return method;
}

async function updateById(id, changes, user, proof) {
    const method = await requireRowRole(user, tableName, id, OWNERS);
    await requireRecentSignIn(user, proof);
    if (Object.keys(changes).length === 0) return method;
    const [updated] = await knex(tableName).update(changes).where({id: method.id}).returning('*');
    return updated;
}

async function deleteById(id, user, proof) {
    const method = await requireRowRole(user, tableName, id, OWNERS);
    await requireRecentSignIn(user, proof);
    const business = await findRow('businesses', method.business_id);
    requireStripeCredentials(business);
    await stripe.accounts.deleteExternalAccount(business.stripe_account_id, method.stripe_external_account_id);
    await knex(tableName).del().where({id: method.id});
}

module.exports = {getAll, getById, create, updateById, deleteById};
