const knex = require('../db');
const {MANAGEMENT, STAFF, MEMBERS, hasRole, requireRole, findRow, requireRow, pick, belongsToBusiness} = require('../../utils/authz');
const {ForbiddenError} = require('../../utils/errors');
const {PaymentError} = require('../../utils/card_payments');
const {paginate} = require('../../utils/pagination');
const {activePayments, withPaymentState, alreadyPaid, requireNoCancellation} = require('../bookings/payments');
const {releaseAbandoned} = require('../payment_methods/card_payment');
const {userView, viewerLevel} = require('../../utils/visibility');
const tableName = 'transactions';
const emberModelName = 'transaction';
const {objectToEmber, arrayToEmber, sideload} = require('../ember');

const PAYMENT_METHOD_FIELDS = ['id', 'business_id', 'user_id', 'last_digits', 'payment_method_type'];

async function addAllTransactionRelations(emberObjects, level = 'public') {
    const attributes = emberObjects.map((obj) => obj.attributes);
    const users = await knex('users').whereIn('id', attributes.map((row) => row.user_id));
    const paymentMethods = await knex('payment_methods').whereIn('id', attributes.map((row) => row.payment_method_id));
    const bookings = await withPaymentState(await knex('bookings').whereIn('id', attributes.map((row) => row.booking_id)));
    // The time of a booking is that of its venue, even if it is closed by now.
    const venues = await knex('venues').whereIn('id', bookings.map((booking) => booking.venue_id));

    const result = {data: emberObjects, included: []};
    for (const obj of emberObjects) {
        const {user_id, payment_method_id, booking_id} = obj.attributes;
        obj.relationships = {};
        const user = users.find(({id}) => id === user_id);
        if (user) sideload(result, obj, 'user', objectToEmber(userView(user, level), 'user'));
        const method = paymentMethods.find(({id}) => id === payment_method_id);
        if (method) sideload(result, obj, 'payment-method', objectToEmber(pick(method, PAYMENT_METHOD_FIELDS), 'payment-method'));
        const booking = bookings.find(({id}) => id === booking_id);
        if (booking) {
            const related = objectToEmber(booking, 'booking');
            const venue = venues.find(({id}) => id === booking.venue_id);
            if (venue) sideload(result, related, 'venue', objectToEmber(venue, 'venue'));
            sideload(result, obj, 'booking', related);
        }
    }
    return result;
}

// Staff see the business's payments; a customer sees only their own.
async function getAll(user, businessId, page) {
    await requireRole(user, businessId, MEMBERS);
    const where = {business_id: businessId};
    if (!(await hasRole(user, businessId, STAFF))) where.user_id = user.id;
    const {rows, meta} = await paginate(knex(tableName).select('*').where(where)
        .orderBy([{column: 'created_at', order: 'desc', nulls: 'last'}, {column: 'id', order: 'desc'}]), page);
    const result = await addAllTransactionRelations(arrayToEmber(rows, emberModelName), await viewerLevel(user, businessId));
    return {...result, meta};
}

async function getById(id, user) {
    const obj = await findRow(tableName, id);
    if (!obj) return null;
    if (obj.user_id !== user.id) await requireRole(user, obj.business_id, STAFF);
    const level = await viewerLevel(user, obj.business_id);
    const result = await addAllTransactionRelations([objectToEmber(obj, emberModelName)], level);
    return {...result, data: result.data[0]};
}

const cancelled = () => new PaymentError('This booking was cancelled', 409);

// Card payments are recorded by the server only. Management may note a cash payment.
async function create(attributes, user) {
    const businessId = attributes.business_id;
    await requireRole(user, businessId, MANAGEMENT);
    const booking = await requireRow('bookings', attributes.booking_id);
    if (attributes.payment_method_type !== 'cash' || booking.business_id !== businessId
        || (attributes.user_id && !(await belongsToBusiness(attributes.user_id, businessId)))) {
        throw new ForbiddenError();
    }
    const business = await findRow('businesses', businessId);
    requireNoCancellation(booking);
    if (booking.cancelled_at) throw cancelled();
    // Somebody whose card did not work may pay in cash instead.
    await releaseAbandoned(booking, {stripeAccount: business.stripe_account_id});
    return knex.transaction(async (trx) => {
        // Locked, and claimed like a card payment: see payment_methods/card_payment.js.
        const current = await trx('bookings').where({id: booking.id}).forUpdate().first();
        requireNoCancellation(current);
        if (current.cancelled_at) throw cancelled();
        if (await activePayments(booking.id, {db: trx}).first('id')) throw alreadyPaid();
        const now = new Date();
        const [transaction] = await trx(tableName).insert({
            ...attributes,
            user_id: attributes.user_id || current.customer_id,
            active_booking_id: booking.id,
            amount_in_cents: current.amount_in_cents,
            currency: business.currency_code?.toLowerCase(),
            created_at: now,
            updated_at: now,
        }).onConflict('active_booking_id').ignore().returning('*');
        if (!transaction) throw alreadyPaid();
        return transaction;
    });
}

module.exports = {
    getAll,
    getById,
    create,
};
