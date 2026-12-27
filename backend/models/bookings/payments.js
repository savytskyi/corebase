// What has been, or is being, paid for a booking: the only definition of where a payment stands.
// The clients get the result as `payment_state` and do not work it out themselves.
//
// transactions.stripe_status first follows the payment intent (confirming, requires_action,
// processing, succeeded ...). Once the money is on its way back it follows the refund, and
// never returns: see setIntentStatus, and refunds.js for the statuses of refunds.
const knex = require('../db');
const {ConflictError} = require('../../utils/errors');
const {PaymentError} = require('../../utils/card_payments');

// Statuses in which Stripe holds, or may still take, the money.
const MONEY_MOVING = ['succeeded', 'processing', 'requires_capture'];
// Nothing is held any more: given back, or cancelled at Stripe before it was taken.
const RETURNED = ['refunded', 'canceled'];
const HELD_STATUSES = [...MONEY_MOVING, 'refund_failed'];
const NOT_HELD = ['refund_pending', ...RETURNED];
const RETURNING = ['refund_pending', 'refunded'];
const CASH = {payment_method_type: 'cash'};
const REFUND_PHASE = [...RETURNED, 'refund_pending', 'refund_failed'];

// Cash payments, and card payments that were not given back. `exceptIntentId` leaves one out.
function activePayments(bookingId, {exceptIntentId, db = knex} = {}) {
    return db('transactions').where({booking_id: bookingId}).where((q) => {
        q.where({payment_method_type: 'cash'}).orWhereNotNull('stripe_payment_intent_id');
    }).where((q) => q.whereNull('stripe_status').orWhereNotIn('stripe_status', RETURNED))
        .modify((q) => {
            if (exceptIntentId) q.where((w) => w.whereNull('stripe_payment_intent_id').orWhereNot({stripe_payment_intent_id: exceptIntentId}));
        });
}

// Notes the status of the payment intent, and returns whether it did. Answers of Stripe and its
// events arrive in any order, so a late one must not undo a refund or a payment. The condition is
// part of the update: nothing can change between checking and writing.
async function setIntentStatus(db, id, status) {
    const final = status === 'succeeded' ? REFUND_PHASE : [...REFUND_PHASE, 'succeeded'];
    const count = await db('transactions').where({id})
        .where((q) => q.whereNull('stripe_status').orWhereNotIn('stripe_status', final))
        .update({stripe_status: status, updated_at: new Date()});
    return count > 0;
}

// Locks a payment for a change. The booking comes first, as everywhere, so that two changes
// can not wait for each other.
async function lockPayment(trx, {id, booking_id}) {
    await trx('bookings').where({id: booking_id}).forUpdate().first('id');
    return trx('transactions').where({id}).forUpdate().first();
}

// 'cash' (paid, or to be paid, at the venue), 'unpaid', 'processing' (charged; Stripe has not
// reported it yet), 'paid', 'refund_pending', 'refunded', 'refund_failed' (cancelled, but the
// business still has the money) or 'not_charged' (cancelled before it was paid).
function paymentState(booking, transactions) {
    const isCancelled = Boolean(booking.cancelled_at);
    const has = (...statuses) => transactions.some((row) => statuses.includes(row.stripe_status));
    // A failed refund leaves the money with the business.
    const holds = (row) => !NOT_HELD.includes(row.stripe_status)
        && (Boolean(row.cleared_at) || HELD_STATUSES.includes(row.stripe_status));

    if (transactions.some((row) => row.payment_method_type === CASH.payment_method_type)) return 'cash';
    const held = transactions.filter(holds);
    if (held.length > 0) {
        if (isCancelled) return 'refund_failed';
        return held.some((row) => row.cleared_at || row.stripe_status === 'refund_failed') ? 'paid' : 'processing';
    }
    if (booking.payment_method_type === 'cash' && !isCancelled) return 'cash';
    if (has('refund_pending')) return 'refund_pending';
    if (has('refunded')) return 'refunded';
    if (booking.payment_method_type === 'cash') return 'cash';
    return isCancelled ? 'not_charged' : 'unpaid';
}

// SQL equivalents of the listable states above, applied before pagination.
const transactionsForBooking = () => knex('transactions').whereColumn('transactions.booking_id', 'bookings.id');
const cashReceipt = () => transactionsForBooking().where(CASH);
const heldPayment = () => transactionsForBooking()
    .where((q) => q.whereNull('stripe_status').orWhereNotIn('stripe_status', NOT_HELD))
    .where((q) => q.whereNotNull('cleared_at').orWhereIn('stripe_status', HELD_STATUSES));

const LIST_FILTERS = {
    cash: (q) => q.where((match) => match.whereExists(cashReceipt())
        .orWhere((method) => method.where(CASH).whereNotExists(heldPayment())
            .where((booking) => booking.whereNull('cancelled_at')
                .orWhereNotExists(transactionsForBooking().whereIn('stripe_status', RETURNING))))),
    paid: (q) => q.whereNull('cancelled_at').whereNotExists(cashReceipt())
        .whereExists(heldPayment().where((row) => row.whereNotNull('cleared_at').orWhere('stripe_status', 'refund_failed'))),
    waiting: (q) => q.whereNull('cancelled_at').whereNot(CASH).whereNotExists(cashReceipt())
        .whereNotExists(heldPayment()).whereNotExists(transactionsForBooking().whereIn('stripe_status', RETURNING)),
};

// The bookings with their payment_state, as clients get them.
async function withPaymentState(bookings, transactions = null) {
    const rows = transactions ?? await knex('transactions').whereIn('booking_id', bookings.map(({id}) => id));
    return bookings.map((booking) => ({
        ...booking,
        payment_state: paymentState(booking, rows.filter((row) => row.booking_id === booking.id)),
    }));
}

const acceptsCash = (business) => business.is_cash_payments_available !== false;

function requireCash(business) {
    if (!acceptsCash(business)) throw new PaymentError('This business does not accept cash. Please pay by card');
}

// A submitted cash quote is an agreement to a particular total. Older callers may omit it.
function requireCashQuote(expected, amount, currency) {
    if (expected === null || expected === undefined || expected === amount) return;
    const error = new ConflictError('The booking price changed. Review the current quote and try again');
    error.reason = 'booking_price_changed';
    error.details = {quote: {amount_in_cents: amount, currency_code: currency?.toLowerCase() ?? null}};
    throw error;
}

const alreadyPaid = () => new PaymentError('This booking is already paid or a payment is in progress', 409);

// Changing the list price by the item delta preserves any agreed discount or surcharge.
const priceWithItemChange = (booking, difference) => Math.max(0, (booking.amount_in_cents ?? 0) + difference);

// The caller holds the booking lock. Standalone item edits also protect a price delta
// that happens to leave a discounted total at zero.
function requireNoCancellation(booking) {
    if (booking.cancellation_attempt) {
        throw new ConflictError('Cancellation is in progress. Please retry cancellation before changing this booking');
    }
}

async function requireSettleable(trx, booking, changes, {itemPriceChanged = false} = {}) {
    requireNoCancellation(booking);
    const differs = (key) => changes[key] !== undefined && changes[key] !== booking[key];
    const isPriced = itemPriceChanged || differs('amount_in_cents');
    if (!isPriced && !differs('payment_method_type')) return;
    if (booking.cancelled_at) throw new ConflictError('The payment of a cancelled booking can not be changed');
    if (await activePayments(booking.id, {db: trx}).first('id')) {
        if (isPriced) throw new ConflictError('This booking is already paid, so its price can not change');
        throw alreadyPaid();
    }
}

module.exports = {LIST_FILTERS, MONEY_MOVING, RETURNED, REFUND_PHASE, activePayments, setIntentStatus, lockPayment, paymentState,
    withPaymentState, requireCash, requireCashQuote, alreadyPaid, priceWithItemChange, requireNoCancellation, requireSettleable};
