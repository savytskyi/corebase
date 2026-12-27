// Bookings that were to be paid online, and were not in time, give their time back.
//
// Only a booking that never took any money expires: one that was paid, also in cash, or refunded is
// for people to decide about. So is an appointment that has begun: its customer may be there.
const knex = require('../db');
const {findRow} = require('../../utils/authz');
const {PaymentError} = require('../../utils/card_payments');
const {holdMinutes} = require('../../utils/payment_hold');
const {logError} = require('../../utils/log');
const {releaseAbandoned} = require('../payment_methods/card_payment');
const {MONEY_MOVING, activePayments} = require('./payments');
const {CANCELLATION_LEASE_MS, markCancelled, tellEmployees} = require('./cancel');

const INTERVAL_MS = 60 * 1000;

const everPaid = (db) => db('transactions').whereRaw('transactions.booking_id = bookings.id').where((q) => {
    q.where({payment_method_type: 'cash'}).orWhereNotNull('cleared_at')
        .orWhereIn('stripe_status', [...MONEY_MOVING, 'refund_pending', 'refunded', 'refund_failed']);
});

function overdue(db) {
    const now = new Date();
    return db('bookings').select('bookings.*').whereNull('cancelled_at')
        .where((q) => q.whereNull('cancellation_attempt')
            .orWhere('cancellation_started_at', '<=', new Date(now.getTime() - CANCELLATION_LEASE_MS)))
        .where('payment_due_at', '<=', now).where('start_at', '>', now)
        .whereNot({payment_method_type: 'cash'}).where('amount_in_cents', '>', 0)
        .whereNotExists(everPaid(db));
}

async function expire(booking) {
    // First of all nothing may be charged any more. Throws if a payment has gone through after all.
    const business = await findRow('businesses', booking.business_id);
    await releaseAbandoned(booking, {stripeAccount: business.stripe_account_id});

    const cancelled = await knex.transaction(async (trx) => {
        // Payments, changes and cancellations lock the booking, too. What they did while this waited
        // only shows to the queries after it.
        await trx('bookings').where({id: booking.id}).forUpdate().first('id');
        if (!(await overdue(trx).where({id: booking.id}).first())) return null;
        // A payment that has just begun decides itself; the next run sees what became of it.
        if (await activePayments(booking.id, {db: trx}).first('id')) return null;
        return markCancelled(trx, booking.id, null);
    });
    await tellEmployees(cancelled);
}

async function expireUnpaid() {
    for (const booking of await overdue(knex).orderBy('payment_due_at')) {
        try {
            await expire(booking);
        } catch (err) {
            // 409: it is being paid. Anything else is tried again in the next run.
            if (!(err instanceof PaymentError && err.status === 409)) logError(`Booking ${booking.id} could not expire`, err);
        }
    }
}

// One run after the other, for as long as the server runs.
function startExpiry() {
    if (!holdMinutes()) return;
    const run = async () => {
        await expireUnpaid().catch((err) => logError('Unpaid bookings could not be read', err));
        setTimeout(run, INTERVAL_MS);
    };
    run();
}

module.exports = {expireUnpaid, startExpiry};
