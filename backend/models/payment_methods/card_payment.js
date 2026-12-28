// Paying for a booking by card: a direct charge on the business's connected account.
// Amount and currency always come from the database, never from the client.
const knex = require('../db');
const {STAFF, MEMBERS, hasRole, requireRole, findRow, requireRow} = require('../../utils/authz');
const {ForbiddenError} = require('../../utils/errors');
const {requireStripeCredentials, requireCardPayments, requireCardCurrency, requireNewCharge, PaymentError} = require('../../utils/card_payments');
const stripe = require('../../utils/stripe');
const {redact, logError} = require('../../utils/log');
const {MONEY_MOVING, RETURNED, REFUND_PHASE, activePayments, setIntentStatus, alreadyPaid, requireNoCancellation} = require('../bookings/payments');
const {loadUser} = require('../users/records');
const {createStripeCustomer} = require('../users/stripe_customer');
const {stopIntent} = require('./intents');

// Cards only: they work in every country and currency, 3-D Secure included, and need no capability
// beyond those that onboarding requests (models/businesses/stripe_account.js).
const PAYMENT_METHOD_TYPES = ['card'];

const givenBack = () => new PaymentError('This payment was cancelled or given back', 409);
const priceChanged = () => new PaymentError('The price of this booking has changed. Please check it and try again', 409);

// Whether a booking may be charged to a card at all. Checked again under its lock.
function requireChargeable(booking) {
    requireNoCancellation(booking);
    if (booking.cancelled_at || booking.deleted_at) throw new PaymentError('This booking was cancelled', 409);
    if (booking.payment_method_type === 'cash') throw new PaymentError('This booking is paid in cash', 409);
}

function requireBeforeDeadline(booking) {
    if (booking.payment_due_at && booking.payment_due_at <= new Date()) {
        throw new PaymentError('The payment deadline for this booking has passed', 409);
    }
}

// The business, the booking and the price, as far as this user may pay for them.
async function payable(bookingId, businessId, user) {
    await requireRole(user, businessId, MEMBERS);
    const business = await findRow('businesses', businessId);
    requireStripeCredentials(business);
    const booking = await requireRow('bookings', bookingId);
    if (booking.business_id !== businessId
        || (booking.customer_id !== user.id && !(await hasRole(user, businessId, STAFF)))) {
        throw new ForbiddenError();
    }
    requireChargeable(booking);
    if (!(booking.amount_in_cents > 0)) throw new PaymentError('This booking has nothing to pay');
    return {business, booking, currency: business.currency_code?.toLowerCase(), account: {stripeAccount: business.stripe_account_id}};
}

// A saved card is private to the person who saved it, in the business where they saved it.
async function ownCard(user, businessId, where) {
    const method = await knex('payment_methods').where({...where, user_id: user.id, business_id: businessId}).first();
    if (!method) throw new ForbiddenError();
    return method;
}

// An abandoned attempt (e.g. 3-D Secure never finished) is cancelled at Stripe before
// another may start. Anything that took, or may take, money blocks a new payment.
async function releaseAbandoned(booking, account) {
    for (const row of await activePayments(booking.id)) {
        if (row.payment_method_type === 'cash' && !row.stripe_payment_intent_id) throw alreadyPaid();
        if (row.stripe_cleared) throw alreadyPaid();
        const status = await stopIntent(row.stripe_payment_intent_id, account, MONEY_MOVING);
        if (status !== 'canceled') {
            await setIntentStatus(knex, row.id, status);
            throw alreadyPaid();
        }
        await knex('transactions').where({id: row.id}).del();
    }
}

// Whether an intent is over: another payment needs another one.
async function isSpent({id, status}) {
    return status === 'canceled' || Boolean(await knex('transactions').where({stripe_payment_intent_id: id})
        .whereIn('stripe_status', RETURNED).first('id'));
}

// `expectedAmount` is the price the customer has seen and agreed to.
async function createIntent(bookingId, stripePaymentMethodId, businessId, expectedAmount, user) {
    const {business, booking, currency, account} = await payable(bookingId, businessId, user);
    requireCardPayments(business);
    requireBeforeDeadline(booking);
    if (booking.amount_in_cents !== expectedAmount) throw priceChanged();
    await ownCard(user, business.id, {stripe_payment_method_id: stripePaymentMethodId});
    await requireNewCharge(business);
    await releaseAbandoned(booking, account);

    let payer = await loadUser(user.id, business.id);
    if (!payer.stripe_customer_id) {
        await createStripeCustomer(payer, business.id);
        payer = await loadUser(user.id, business.id);
    }
    if (!payer.stripe_customer_id) throw new PaymentError('Could not create a Stripe customer');

    const card = await stripe.paymentMethods.retrieve(stripePaymentMethodId, account);
    if (!card.customer) {
        await stripe.paymentMethods.attach(stripePaymentMethodId, {customer: payer.stripe_customer_id}, account);
    }

    const params = {
        payment_method_types: PAYMENT_METHOD_TYPES,
        amount: booking.amount_in_cents,
        currency,
        payment_method: stripePaymentMethodId,
        customer: payer.stripe_customer_id,
        metadata: {booking_id: String(booking.id), business_id: String(business.id)},
    };
    // A repeated request gets the same intent back instead of a second one.
    const key = ['intent', booking.id, params.amount, currency, stripePaymentMethodId, params.customer].join(':');
    requireBeforeDeadline(await requireRow('bookings', booking.id));
    let intent = await stripe.paymentIntents.create(params, {...account, idempotencyKey: key});
    // Stripe replays the first response for a key, even if that intent was cancelled or refunded since.
    for (let i = 0; i < 5; i++) {
        const current = await stripe.paymentIntents.retrieve(intent.id, account);
        if (!(await isSpent(current))) break;
        requireBeforeDeadline(await requireRow('bookings', booking.id));
        intent = await stripe.paymentIntents.create(params, {...account, idempotencyKey: `${key}:after:${intent.id}`});
    }
    return intent;
}

// Notes what became of a payment. The booking may have been cancelled while Stripe was charging
// the card: then the money is on its way back, and the customer must not be told that they paid.
async function settle(rowId, intent) {
    if (await setIntentStatus(knex, rowId, intent.status)) return intent;
    const row = await knex('transactions').where({id: rowId}).first();
    if (row && REFUND_PHASE.includes(row.stripe_status)) throw givenBack();
    return intent;
}

async function confirmIntent(paymentIntentId, paymentMethodId, bookingId, localPaymentMethodId, businessId, user) {
    const {business, booking, currency, account} = await payable(bookingId, businessId, user);
    const method = await ownCard(user, business.id, {id: localPaymentMethodId});
    if (method.stripe_payment_method_id !== paymentMethodId) {
        throw new ForbiddenError();
    }
    const recorded = await knex('transactions').where({stripe_payment_intent_id: paymentIntentId}).first();
    if (recorded && (recorded.booking_id !== booking.id || recorded.user_id !== user.id)) throw new ForbiddenError();

    if (!recorded) {
        requireCardPayments(business);
        requireCardCurrency(business);
    }

    // Check what Stripe holds before any money moves.
    const pending = await stripe.paymentIntents.retrieve(paymentIntentId, account);
    if (!pending || pending.amount !== booking.amount_in_cents || String(pending.currency).toLowerCase() !== (recorded?.currency ?? currency)
        || pending.customer !== method.stripe_customer_id
        || pending.metadata?.booking_id !== String(booking.id)
        || (pending.payment_method && pending.payment_method !== paymentMethodId)) {
        throw new ForbiddenError('The payment does not match this booking');
    }

    if (recorded && pending.status !== 'requires_confirmation') return settle(recorded.id, pending);
    // The request that inserted the claim may still be on its way to Stripe.
    // Report the same pending state as a concurrent insert that lost the claim.
    // A new checkout can cancel an abandoned claim through releaseAbandoned.
    if (recorded?.stripe_status === 'confirming') return pending;
    requireBeforeDeadline(booking);
    await requireNewCharge(business);

    let rowId = recorded?.id;
    if (recorded) {
        if (REFUND_PHASE.includes(recorded.stripe_status)) throw givenBack();
    } else {
        // Claim the booking before charging: the unique column decides between concurrent requests.
        // The booking row is locked so that a cancellation either sees this claim or stops it.
        const [row] = await knex.transaction(async (trx) => {
            const current = await trx('bookings').where({id: booking.id}).forUpdate().first();
            requireChargeable(current);
            requireBeforeDeadline(current);
            if (current.customer_id !== booking.customer_id) throw new ForbiddenError();
            if (current.amount_in_cents !== booking.amount_in_cents) throw priceChanged();
            if (await activePayments(booking.id, {exceptIntentId: paymentIntentId, db: trx}).first('id')) throw alreadyPaid();
            return trx('transactions').insert({
                business_id: business.id,
                user_id: user.id,
                booking_id: booking.id,
                active_booking_id: booking.id,
                payment_method_id: method.id,
                stripe_payment_method_id: paymentMethodId,
                stripe_payment_intent_id: paymentIntentId,
                stripe_status: 'confirming',
                amount_in_cents: booking.amount_in_cents,
                currency,
                payment_method_type: 'card',
                created_at: new Date(),
                updated_at: new Date(),
            }).onConflict('active_booking_id').ignore().returning('id');
        });
        if (!row) {
            const holder = await knex('transactions').where({active_booking_id: booking.id}).first();
            if (holder?.stripe_payment_intent_id === paymentIntentId) return pending;
            throw alreadyPaid();
        }
        rowId = row.id;
    }

    // The provider may already have taken money on a previous call. Those
    // statuses are reconciled above without attempting another confirmation.
    requireBeforeDeadline(await requireRow('bookings', booking.id));
    let intent;
    try {
        intent = await stripe.paymentIntents.confirm(paymentIntentId, {payment_method: paymentMethodId}, account);
    } catch (err) {
        // A declined card and a lost connection look alike here, so ask Stripe what happened.
        // If Stripe can not be asked, the claim stays until a later request resolves it.
        intent = await stripe.paymentIntents.retrieve(paymentIntentId, account).catch(() => null);
        if (!intent) throw err;
        if (![...MONEY_MOVING, 'requires_action'].includes(intent.status)) {
            await knex('transactions').where({id: rowId}).del();
            logError(`Payment intent ${redact(paymentIntentId)} was not confirmed`, err);
            // Card errors are written for the cardholder.
            throw new PaymentError(err.type === 'StripeCardError' ? err.message : 'The payment was not completed. Please try again.');
        }
    }
    if (intent.status === 'requires_payment_method' || intent.status === 'canceled') {
        await knex('transactions').where({id: rowId}).del();
        throw new PaymentError('The payment was declined');
    }
    return settle(rowId, intent);
}

module.exports = {createIntent, confirmIntent, releaseAbandoned};
