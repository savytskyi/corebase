// Cancelling bookings: by management, by their customer, and all of a customer's at once.
const {randomUUID} = require('crypto');
const {setTimeout: wait} = require('timers/promises');
const knex = require('../db');
const {MANAGEMENT, rolesIn, toId} = require('../../utils/authz');
const {ConflictError, ForbiddenError, NotFoundError} = require('../../utils/errors');
const {cardPayments, refundBooking} = require('./refunds');
const {sendCancelledBooking} = require('./emails');

// Cancels a booking and its items together, once: null if it is cancelled already. `userId` is null
// when nobody did it, but the time to pay ran out.
async function markCancelled(trx, id, userId) {
    const current = await trx('bookings').where({id}).forUpdate().first();
    if (current.cancelled_at) return null;
    const change = {cancelled_at: new Date(), cancelled_by_user_id: userId, updated_at: new Date()};
    const [booking] = await trx('bookings').where({id}).update({...change,
        cancellation_attempt: null, cancellation_started_at: null}).returning('*');
    const items = await trx('booking_items').where({booking_id: id}).whereNull('cancelled_at')
        .update(change).returning('*');
    return {booking, items};
}

async function tellEmployees(cancelled) {
    if (cancelled?.items.length > 0) await sendCancelledBooking(cancelled);
}

// Keep the appointment until Stripe accepts the refund. The persisted claim blocks edits
// and new payments while provider calls run outside the transaction. A lost process can be
// recovered by repeating cancellation after the lease; Stripe reuses the same refund key.
const CANCELLATION_LEASE_MS = 10 * 60 * 1000;

async function claimCancellation(trx, id, user, attempt) {
    const current = await trx('bookings').where({id}).forUpdate().first();
    if (!current) throw new NotFoundError();
    const roles = await rolesIn(user.id, current.business_id, trx);
    const isManagement = MANAGEMENT.some((role) => roles.has(role));
    if (!isManagement && current.customer_id !== user.id) throw new ForbiddenError();

    if (current.cancellation_started_at > new Date(Date.now() - CANCELLATION_LEASE_MS)) return null;
    const payments = await cardPayments(current, trx);
    if (!current.cancelled_at && !isManagement && payments.length > 0 && current.start_at <= new Date()) {
        throw new ForbiddenError('Please ask the business to cancel this paid booking');
    }
    if (payments.length === 0) return {cancelled: await markCancelled(trx, id, user.id)};
    await trx('bookings').where({id}).update({cancellation_attempt: attempt, cancellation_started_at: new Date()});
    return {current, payments};
}

async function cancelBooking(id, user) {
    id = toId(id);
    if (!id) throw new NotFoundError();
    const attempt = randomUUID();
    let claim;
    // The usual duplicate sees the first cancellation finish and returns the same result.
    for (let retry = 0; retry < 50; retry++) {
        claim = await knex.transaction((trx) => claimCancellation(trx, id, user, attempt));
        if (claim) break;
        await wait(100);
    }
    if (!claim) throw new ConflictError('Cancellation is still in progress. Please try again');
    if (!claim.payments) return tellEmployees(claim.cancelled);

    let cancelled;
    try {
        await refundBooking(claim.current, claim.payments);
        cancelled = await knex.transaction(async (trx) => {
            const current = await trx('bookings').where({id, cancellation_attempt: attempt}).forUpdate().first();
            if (!current) throw new ConflictError('Cancellation status changed. Please try again');
            return markCancelled(trx, id, user.id);
        });
    } finally {
        await knex('bookings').where({id, cancellation_attempt: attempt})
            .update({cancellation_attempt: null, cancellation_started_at: null});
    }
    await tellEmployees(cancelled);
}

// The bookings of a customer, at any business, that have not started yet.
const upcomingOf = (db, customerId) => db('bookings').where({customer_id: customerId})
    .whereNull('cancelled_at').where('start_at', '>', new Date()).orderBy('start_at');

module.exports = {CANCELLATION_LEASE_MS, markCancelled, tellEmployees, cancelBooking, upcomingOf};
