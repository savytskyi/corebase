// A business's connected Stripe account: onboarding, live status and saved cards.
const knex = require('../db');
const {OWNERS, MEMBERS, requireRole, requireRow} = require('../../utils/authz');
const {ValidationError} = require('../../utils/errors');
const cardPayments = require('../../utils/card_payments');
const {hasStripeCredentials} = require('../../utils/stripe_config');
const stripe = require('../../utils/stripe');
const {logError} = require('../../utils/log');
const {getEmberAddress} = require('../../utils/host_address');
const {createStripeCustomer} = require('../users/stripe_customer');
const {requireRecentSignIn} = require('../users/recent_sign_in');

const VERIFIED_WHEN = ['stripe_charges_enabled', 'stripe_payouts_enabled', 'stripe_details_submitted',
    'stripe_card_payments_enabled', 'stripe_platform_payments_enabled'];

// Live account status for management. The page must load without Stripe.
async function addStripeStatus(obj) {
    if (!hasStripeCredentials() || !obj.stripe_account_id) return;
    try {
        const account = await stripe.accounts.retrieve(obj.stripe_account_id);
        obj.stripe_details_submitted = account.details_submitted;
        obj.stripe_payouts_enabled = account.payouts_enabled;
        obj.stripe_charges_enabled = account.charges_enabled;
        if (account.capabilities) {
            obj.stripe_card_payments_enabled = account.capabilities.card_payments === 'active';
            obj.stripe_platform_payments_enabled = account.capabilities.transfers === 'active';
        }
        const needed = account.verification ? account.verification.fields_needed : account.requirements?.currently_due;
        if (needed) obj.stripe_fields_needed = JSON.stringify(needed);
        obj.stripe_account_verified = VERIFIED_WHEN.every((field) => obj[field] === true);

        const balance = await stripe.balance.retrieve({stripeAccount: obj.stripe_account_id});
        const [available] = balance.available ?? [];
        const [pending] = balance.pending ?? [];
        if (available && pending) {
            obj.stripe_balance_available = available.amount;
            obj.stripe_balance_available_currency = available.currency;
            obj.stripe_balance_pending = pending.amount;
            obj.stripe_balance_pending_currency = pending.currency;
        }
    } catch (err) {
        logError('Could not read the Stripe account', err);
    }
}

// A link to Stripe's onboarding, for the account of the business. Creates the account first if there is none.
// Onboarding asks where payouts go, so it takes the same `proof` as payout accounts.
async function createStripeAccount(businessId, countryCode, user, proof) {
    const business = await requireRow('businesses', businessId);
    await requireRole(user, business.id, OWNERS);
    await requireRecentSignIn(user, proof);
    cardPayments.requireCardPayments();
    cardPayments.requireCardCurrency(business);

    let accountId = business.stripe_account_id;
    if (accountId) {
        await stripe.accounts.retrieve(accountId);
    } else {
        if (!countryCode) throw new ValidationError('Country code is required');
        const account = await stripe.accounts.create(accountDetails(business, countryCode, user));
        accountId = account.id;
        await knex('businesses').update({stripe_account_id: accountId, updated_at: new Date()}).where({id: business.id});
        await createStripeCustomer(user, business.id);
    }

    const host = `${getEmberAddress()}/app/v1/businesses/${business.id}`;
    return stripe.accountLinks.create({
        account: accountId,
        refresh_url: `${host}/callback/stripe/account/refresh`,
        return_url: `${host}/verification`,
        type: 'account_onboarding',
    });
}

function accountDetails(business, countryCode, user) {
    const company = {address: {}};
    const copy = (target, name, value) => {
        if (value !== null && value !== undefined) target[name] = value;
    };
    copy(company.address, 'city', business.city);
    copy(company.address, 'country', business.country);
    copy(company.address, 'state', business.state);
    copy(company.address, 'postal_code', business.zip);
    copy(company.address, 'line1', business.address1);
    copy(company.address, 'line2', business.address2);
    copy(company, 'name', business.company_legal_name);
    copy(company, 'phone', business.phone_number);
    return {
        type: 'custom',
        business_type: business.registration_type || 'company',
        country: countryCode,
        email: user.email,
        capabilities: {card_payments: {requested: true}, transfers: {requested: true}},
        company,
        ...(business.currency_code?.length === 3 ? {default_currency: business.currency_code.toLowerCase()} : {}),
    };
}

// Lets a customer save a card on the business's connected account.
async function createSetupIntent(businessId, user) {
    const business = await requireRow('businesses', businessId);
    await requireRole(user, business.id, MEMBERS);
    await cardPayments.requireNewCharge(business);

    const {stripe_customer_id} = await createStripeCustomer(user, business.id);
    return stripe.setupIntents.create({
        // As in payment_methods/card_payment.js. Other types need a capability of their own.
        payment_method_types: ['card'],
        usage: 'off_session',
        ...(stripe_customer_id ? {customer: stripe_customer_id} : {}),
    }, {stripeAccount: business.stripe_account_id});
}

module.exports = {addStripeStatus, createStripeAccount, createSetupIntent};
