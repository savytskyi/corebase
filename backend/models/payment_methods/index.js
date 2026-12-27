const knex = require('../db');
const {MEMBERS, requireRole, findRow, requireRow} = require('../../utils/authz');
const {ForbiddenError, ConflictError} = require('../../utils/errors');
const {requireCardPayments, PaymentError} = require('../../utils/card_payments');
const stripe = require('../../utils/stripe');
const {createIntent, confirmIntent} = require('./card_payment');
const {loadUser} = require('../users/records');
const {createStripeCustomer} = require('../users/stripe_customer');
const tableName = 'payment_methods';

// A saved card is private to the person who saved it.
function getAll(user, businessId) {
    return knex(tableName).where({business_id: businessId, user_id: user.id}).orderBy('id');
}

async function getById(id, user) {
    const method = await requireRow(tableName, id);
    if (method.user_id !== user.id) throw new ForbiddenError();
    return method;
}

// The person's record in the business, with a Stripe customer where one can exist.
async function payerOf(user, business) {
    const payer = await loadUser(user.id, business.id);
    return payer.stripe_customer_id ? payer : createStripeCustomer(payer, business.id);
}

async function create(attributes, user) {
    const {business_id: businessId, stripe_payment_method_id: stripeId} = attributes;
    await requireRole(user, businessId, MEMBERS);
    // Cards live on the business's connected account, so it needs one.
    const business = await findRow('businesses', businessId);
    requireCardPayments(business);
    const account = {stripeAccount: business.stripe_account_id};

    let lastDigits = attributes.last_digits;
    if (lastDigits === null || lastDigits === undefined) {
        const card = await stripe.paymentMethods.retrieve(stripeId, account);
        lastDigits = card?.card?.last4;
        if (!lastDigits) throw new PaymentError('This payment method can not be used');
    }

    const {stripe_customer_id} = await payerOf(user, business);
    if (stripe_customer_id) {
        await stripe.paymentMethods.attach(stripeId, {customer: stripe_customer_id}, account);
        await stripe.customers.update(stripe_customer_id, {invoice_settings: {default_payment_method: stripeId}}, account);
    }

    const now = new Date();
    const [method] = await knex(tableName).insert({...attributes, last_digits: lastDigits, user_id: user.id,
        stripe_customer_id, created_at: now, updated_at: now}).returning('*');
    return method;
}

async function deleteById(id, user) {
    const method = await getById(id, user);
    // Cards live on the account of one business; another's can not take over.
    const next = await knex(tableName).where({user_id: user.id, business_id: method.business_id})
        .whereNot({id: method.id}).first();
    if (!next) {
        throw new ConflictError('Can not remove the Payment Method. Account has to have at least one Payment Method.');
    }

    const business = await findRow('businesses', method.business_id);
    const {stripe_customer_id} = await loadUser(user.id, business.id) ?? {};
    if (stripe_customer_id) {
        if (!next.stripe_payment_method_id) throw new ConflictError('Can not change default payment method for account');
        const account = {stripeAccount: business.stripe_account_id};
        // First the new default: the old one stays if that fails.
        await stripe.customers.update(stripe_customer_id,
            {invoice_settings: {default_payment_method: next.stripe_payment_method_id}}, account);
        await stripe.paymentMethods.detach(method.stripe_payment_method_id, account);
    } else {
        console.warn('Payment method removed without detaching it: its owner has no Stripe customer');
    }
    await knex(tableName).del().where({id: method.id});
}

module.exports = {
    getAll,
    getById,
    create,
    deleteById,
    createPaymentIntent: createIntent,
    confirmPaymentIntent: confirmIntent,
};
