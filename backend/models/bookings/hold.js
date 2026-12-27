// What a change of a booking means for the time it holds. Call these within its transaction.
const {holdMinutes} = require('../../utils/payment_hold');
const {ConflictError} = require('../../utils/errors');

// Whether a booking is to be paid online. It may have been paid already: see expiry.js.
const awaitsPayment = ({cancelled_at, payment_method_type, amount_in_cents}) =>
    !cancelled_at && payment_method_type !== 'cash' && amount_in_cents > 0;

// When a booking made, or changed, now has to be paid; null if it need not be, or may wait forever.
function paymentDue(booking) {
    const minutes = holdMinutes();
    return minutes && awaitsPayment(booking) ? new Date(Date.now() + minutes * 60000) : null;
}

const differ = (before, after, keys) => keys.some((key) => before[key]?.valueOf() !== after[key]?.valueOf());

// A booking that waits for its payment gets the full time again when staff change what is to be
// paid, or for when. A customer can change neither. Bookings from before there was a limit have none.
function nextPaymentDue(before, after) {
    const isRenewed = !awaitsPayment(before)
        || (before.payment_due_at && differ(before, after, ['amount_in_cents', 'start_at', 'end_at']));
    return isRenewed || !awaitsPayment(after) ? paymentDue(after) : before.payment_due_at;
}

// Nobody books for an account that was closed. The lock lets a closing account wait for this booking,
// or this booking for it: see models/users/closing.js.
async function requireCustomer(trx, customerId) {
    const customer = await trx('users').where({id: customerId}).forKeyShare().first('deleted_at');
    if (!customer || customer.deleted_at) throw new ConflictError('The account of this customer was deleted');
}

// Completes a change of a booking or its items. Returns the booking as it is now.
async function finishChange(trx, before, after) {
    if (after.start_at > new Date() && differ(before, after, ['customer_id', 'start_at'])) {
        await requireCustomer(trx, after.customer_id);
    }
    const payment_due_at = nextPaymentDue(before, after);
    if (!differ(after, {payment_due_at}, ['payment_due_at'])) return after;
    const [booking] = await trx('bookings').where({id: after.id}).update({payment_due_at}).returning('*');
    return booking;
}

module.exports = {paymentDue, requireCustomer, finishChange};
