// Giving card payments back, and what became of it.
//
// Every refund of a payment is stored with its Stripe id (payment_refunds), whoever made it: a
// cancelled booking, or somebody in the Stripe dashboard. The status of the payment is worked out
// from all of them, so it does not matter how often or in which order Stripe reports them.
const {randomUUID} = require('crypto');
const knex = require('../db');
const {requireStripeCredentials, PaymentError} = require('../../utils/card_payments');
const stripe = require('../../utils/stripe');
const {reportError} = require('../../utils/log');
const {activePayments, lockPayment, REFUND_PHASE} = require('./payments');
const {stopIntent} = require('../payment_methods/intents');

// A refund only ever moves up: even one that succeeded can still be returned by the bank.
const RANK = {pending: 0, requires_action: 0, succeeded: 1, failed: 2, canceled: 2, refused: 2};
const rank = (status) => RANK[status] ?? 0;
const isDead = ({status}) => rank(status) === 2;
const MAX_TRIES = 5;

const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

function cardPayments(booking, db = knex) {
    return activePayments(booking.id, {db}).whereNotNull('stripe_payment_intent_id');
}

async function listRefunds(intentId, account) {
    const {data} = await stripe.refunds.list({payment_intent: intentId, limit: 100}, account);
    return data;
}

// Stores refunds as Stripe describes them, and updates the payment. Returns whether all of the
// money went, or is going, back, and how many refunds did not work out.
async function recordRefunds(trx, payment, refunds) {
    const row = await lockPayment(trx, payment);
    const now = new Date();
    for (const {id, amount, status} of refunds) {
        const stored = await trx('payment_refunds').where({id}).first();
        if (!stored) {
            await trx('payment_refunds').insert({id, transaction_id: row.id, amount_in_cents: amount, status,
                created_at: now, updated_at: now});
        } else if (rank(status) > rank(stored.status)) {
            await trx('payment_refunds').where({id}).update({status, updated_at: now});
        }
    }

    const all = await trx('payment_refunds').where({transaction_id: row.id}).orderBy('created_at');
    const total = (list) => list.reduce((sum, refund) => sum + refund.amount_in_cents, 0);
    const price = row.amount_in_cents || 1;
    const live = all.filter((refund) => !isDead(refund));
    const dead = all.filter(isDead);
    const isReturning = total(live) >= price;

    let status = null;
    if (total(live.filter((refund) => refund.status === 'succeeded')) >= price) status = 'refunded';
    else if (isReturning) status = 'refund_pending';
    // Without the failed one everything would have been given back. Partial refunds change nothing.
    else if (dead.some((refund) => total([...live, refund]) >= price)) status = 'refund_failed';
    if (status) {
        await trx('transactions').where({id: row.id}).update({stripe_status: status, updated_at: now,
            ...(status === 'refunded' ? {active_booking_id: null} : {})});
    }
    if (isReturning) {
        await trx('bookings').where({id: row.booking_id}).update({stripe_refund_id: live.at(-1).id, updated_at: now});
    }
    return {isReturning, refused: dead.length};
}

const notRefunded = (booking) => new PaymentError(booking.cancelled_at
    ? 'The payment could not be refunded. Please try again'
    : 'The payment could not be refunded, so the booking was not cancelled');

// Refunds what is left of a payment that succeeded, or throws.
async function giveBack(booking, payment, account) {
    const intentId = payment.stripe_payment_intent_id;
    const record = (refunds) => knex.transaction((trx) => recordRefunds(trx, payment, refunds));
    for (let i = 0; i < MAX_TRIES; i++) {
        // Stripe knows of refunds that we may not have heard of yet.
        const {isReturning, refused} = await record(await listRefunds(intentId, account));
        if (isReturning) return;
        try {
            // Stripe answers a known key with the first response, also if that was an error or if the
            // refund has failed since. So requests share a key until one is known not to have worked.
            // More than the payment can not be refunded, whatever the key.
            const refund = await stripe.refunds.create({payment_intent: intentId},
                {...account, idempotencyKey: `refund:${payment.id}:${refused}`});
            if ((await record([refund])).isReturning) return;
            break;
        } catch (err) {
            // 409: the same request is being answered right now. Then the list will tell.
            if (err.statusCode === 409 || err.code === 'charge_already_refunded') {
                await wait(100 * 2 ** i);
                continue;
            }
            // Without a response the refund may exist, and the key has to stay the same.
            if (err.statusCode) await record([{id: `refused_${randomUUID()}`, amount: 0, status: 'refused'}]);
            reportError(`Refund of transaction ${payment.id} failed`, err);
            throw notRefunded(booking);
        }
    }
    reportError('Refund', new Error(`Transaction ${payment.id} could not be refunded`));
    throw notRefunded(booking);
}

// Throws unless every payment was, or is being, given back or was cancelled. Safe to repeat.
async function refundBooking(booking, payments) {
    if (payments.length === 0) return;
    const business = await knex('businesses').where({id: booking.business_id}).first();
    requireStripeCredentials(business);
    const account = {stripeAccount: business.stripe_account_id};

    for (const payment of payments) {
        const status = await stopIntent(payment.stripe_payment_intent_id, account);
        if (status === 'succeeded') {
            await giveBack(booking, payment, account);
        } else if (status === 'canceled') {
            await knex('transactions').where({id: payment.id})
                .where((q) => q.whereNull('stripe_status').orWhereNotIn('stripe_status', REFUND_PHASE))
                .update({stripe_status: 'canceled', active_booking_id: null, updated_at: new Date()});
        } else {
            throw new PaymentError('The payment is still being processed. Please try again later', 409);
        }
    }
}

module.exports = {cardPayments, listRefunds, recordRefunds, refundBooking};
