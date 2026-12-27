// Keep existing provider operations accessible when new card work is disabled.
const {AppError, UnavailableError} = require('./errors');
const {hasStripeCredentials, stripeReady} = require('./stripe_config');

const stripe = require('./stripe');
const {logError} = require('./log');

// Stripe presentment currencies with ordinary two-decimal minor units.
const CURRENCIES = new Set(['aud', 'cad', 'chf', 'eur', 'gbp', 'nzd', 'usd']);
const supportsCurrency = (code) => CURRENCIES.has(code?.toLowerCase());
const canCharge = (account) => account.charges_enabled === true && account.capabilities?.card_payments === 'active';

class PaymentError extends AppError {
    constructor(message, status = 400) {
        super(message, status);
    }
}

function requireStripeCredentials(business) {
    if (!hasStripeCredentials()) throw new PaymentError('Card payments are not configured on this installation');
    if (business !== undefined && !business?.stripe_account_id) {
        throw new PaymentError('This business does not accept card payments');
    }
}

function requireCardPayments(business) {
    if (!stripeReady()) {
        throw new PaymentError('Card payments are not configured on this installation. Set a Stripe key and connected-account webhook');
    }
    requireStripeCredentials(business);
}

function requireCardCurrency(business) {
    if (!supportsCurrency(business.currency_code)) {
        throw new PaymentError('Card payments are unavailable in this currency');
    }
}

function cardsAvailable(business) {
    return Boolean(stripeReady() && business.stripe_account_id && supportsCurrency(business.currency_code)
        && business.stripe_charges_enabled && business.stripe_card_payments_enabled);
}

// Provider state, rather than a cached webhook or onboarding flag, decides whether money can move.
async function requireNewCharge(business) {
    requireCardPayments(business);
    requireCardCurrency(business);
    const account = await stripe.accounts.retrieve(business.stripe_account_id).catch((err) => {
        logError('Could not verify card payment capability', err);
        throw new UnavailableError('Card payments are temporarily unavailable. Please try again or contact the business');
    });
    if (account.id !== business.stripe_account_id || !canCharge(account)) {
        throw new PaymentError('This business cannot currently accept card payments. Please contact the business', 409);
    }
}

module.exports = {supportsCurrency, cardsAvailable, requireStripeCredentials, requireCardPayments, requireCardCurrency,
    requireNewCharge, PaymentError};
