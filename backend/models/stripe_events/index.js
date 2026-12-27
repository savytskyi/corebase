// What Stripe tells about payments and accounts, applied to our records.
const knex = require('../db');
const stripe = require('../../utils/stripe');
const {UnavailableError} = require('../../utils/errors');
const {reportError} = require('../../utils/log');
const {setIntentStatus, lockPayment} = require('../bookings/payments');
const {listRefunds, recordRefunds} = require('../bookings/refunds');
const {emailHTMLForStripeBusinessVerification} = require('../../emails/templates');
const {sendEmail} = require('../../utils/mailer');

// The payment an event is about, only if it belongs to the account that sent the event.
function paymentOf(db, business, intentId) {
    return intentId ? db('transactions')
        .where({business_id: business.id, stripe_payment_intent_id: intentId}).first() : null;
}

async function applyRefund(db, business, refund) {
    const row = await paymentOf(db, business, refund.payment_intent);
    if (!row) return;
    await recordRefunds(db, row, [refund]);
    if (refund.status === 'failed') {
        reportError('Stripe event', new Error(`Refund ${refund.id} failed for transaction ${row.id}`));
    }
}

const HANDLERS = {
    async 'charge.succeeded'(db, business, charge) {
        const found = await paymentOf(db, business, charge.payment_intent);
        if (!found || charge.paid !== true || charge.status !== 'succeeded') return;
        const row = await lockPayment(db, found);
        if (!row) return;
        if (charge.amount !== row.amount_in_cents || (row.currency && charge.currency !== row.currency)) {
            reportError('Stripe event', new Error(`Charge ${charge.id} does not match transaction ${row.id}`));
            return;
        }
        await db('transactions').where({id: row.id}).update({
            stripe_receipt_url: charge.receipt_url,
            stripe_charge_id: charge.id,
            stripe_cleared: true,
            cleared_at: new Date(),
            updated_at: new Date(),
        });
        await setIntentStatus(db, row.id, 'succeeded');
        await db('bookings').where({id: row.booking_id, business_id: business.id})
            .update({stripe_payment_method_id: row.stripe_payment_method_id, transaction_id: row.id});
    },

    async 'payment_intent.payment_failed'(db, business, intent) {
        const row = await paymentOf(db, business, intent.id);
        if (!row || row.stripe_cleared) return;
        await setIntentStatus(db, row.id, 'requires_payment_method');
    },

    // Refunds, also those made in the Stripe dashboard. Partial refunds leave the payment as paid.
    // This event does not say which refund it is about; `refunds` are those Stripe has now.
    async 'charge.refunded'(db, business, charge, refunds) {
        const row = await paymentOf(db, business, charge.payment_intent);
        if (row && refunds) await recordRefunds(db, row, refunds);
    },
    'refund.created': applyRefund,
    'refund.updated': applyRefund,
    'refund.failed': applyRefund,

    // Connect onboarding progress for a business's account
    async 'account.updated'(db, business, snapshot, account) {
        if (snapshot.id !== business.stripe_account_id) return;
        if (account?.id !== business.stripe_account_id) throw new UnavailableError('Stripe account status unavailable');
        const card = account.capabilities?.card_payments === 'active';
        const transfers = account.capabilities?.transfers === 'active';
        const verified = Boolean(account.charges_enabled && account.payouts_enabled && account.details_submitted
            && card && transfers);
        const changed = await db('businesses').where({id: business.id, stripe_account_id: account.id,
            stripe_status_revision: business.stripe_status_revision}).update({
            stripe_status_revision: business.stripe_status_revision + 1,
            stripe_charges_enabled: account.charges_enabled === true,
            stripe_payouts_enabled: account.payouts_enabled === true,
            stripe_details_submitted: account.details_submitted === true,
            stripe_card_payments_enabled: card,
            stripe_platform_payments_enabled: transfers,
            stripe_account_verified: verified,
        });
        // A competing webhook committed after our read began. Roll back this event's receipt
        // so Stripe retries with a fresh observation, instead of replacing that newer state.
        if (!changed) throw new UnavailableError('Stripe account status changed. Please retry this event');
        if (!verified || business.stripe_account_verified) return;
        // Sent once the change is committed.
        return async () => {
            const user = await knex('users').where({id: business.user_id}).first();
            if (user) await sendEmail(emailHTMLForStripeBusinessVerification(user.email, business.display_name));
        };
    },
};

// Each event is applied once. The event id is stored in the same database transaction
// as its effects, so a failed attempt leaves no trace and Stripe's retry runs it again.
async function applyEvent(event) {
    if (await knex('stripe_events').where({id: event.id}).first('id')) return;
    const business = event.account && HANDLERS[event.type]
        ? await knex('businesses').where({stripe_account_id: event.account}).first() : null;
    // Asked before the transaction, which must not wait for Stripe.
    let providerState = null;
    if (business && event.type === 'charge.refunded' && await paymentOf(knex, business, event.data.object.payment_intent)) {
        providerState = await listRefunds(event.data.object.payment_intent, {stripeAccount: event.account});
    }
    if (business && event.type === 'account.updated' && event.data.object.id === event.account) {
        providerState = await stripe.accounts.retrieve(event.account);
    }
    const after = await knex.transaction(async (db) => {
        const [fresh] = await db('stripe_events')
            .insert({id: event.id, type: event.type, created_at: new Date()})
            .onConflict('id').ignore().returning('id');
        return fresh && business ? HANDLERS[event.type](db, business, event.data.object, providerState) : null;
    });
    if (after) await after().catch((err) => reportError('Verification email failed', err));
}

module.exports = {applyEvent};
