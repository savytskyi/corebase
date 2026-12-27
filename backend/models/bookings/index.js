const knex = require('../db');
const {MANAGEMENT, STAFF, MEMBERS, hasRole, rolesIn, requireRole, findRow, requireRow, pick, belongsToBusiness} = require('../../utils/authz');
const {ForbiddenError, ConflictError, ValidationError} = require('../../utils/errors');
const {viewerLevel} = require('../../utils/visibility');
const tableName = 'bookings';
const emberModelName = 'booking';
const {objectToEmber, arrayToEmber} = require('../ember');
const {bookingState, sendNewBooking, sendChangedBooking} = require('./emails');
const {cancelBooking} = require('./cancel');
const {paymentDue, requireCustomer, finishChange} = require('./hold');
const {requireCardPayments, requireNewCharge} = require('../../utils/card_payments');
const scheduling = require('./scheduling');
const {listBookings, SORTS, PAYMENTS} = require('./list');
const {replaceItems} = require('../booking_items');
const {hydrateBookings} = require('./response');
const {activePayments, requireCashQuote, withPaymentState, requireCash, requireNoCancellation, requireSettleable, priceWithItemChange} = require('./payments');
const {releaseAbandoned} = require('../payment_methods/card_payment');
const {SchedulingError, getAvailable} = scheduling;

// Allowance for clocks that differ when a customer books the current slot.
const PAST_GRACE_MS = 5 * 60 * 1000;

// One page of the bookings of a business. Customers see their own only. See list.js for the filters.
async function getAll(user, {business_id: businessId, ...query}) {
    // Anybody may list their own bookings: nobody is refused an empty list.
    if (query.customer_id !== user.id) await requireRole(user, businessId, MEMBERS);
    const isStaff = await hasRole(user, businessId, STAFF);
    if (!isStaff) query.customer_id = user.id;

    const {rows, meta} = await listBookings(businessId, query);
    const result = await hydrateBookings(arrayToEmber(rows, emberModelName), await viewerLevel(user, businessId));
    return {...result, meta};
}

async function getById(id, user) {
    const booking = await findRow(tableName, id);
    if (!booking) return null;
    if (booking.customer_id !== user.id && !(await hasRole(user, booking.business_id, STAFF))) {
        throw new ForbiddenError('Can not view the booking data. Not enough permissions');
    }
    const result = await hydrateBookings([objectToEmber(booking, emberModelName)],
        await viewerLevel(user, booking.business_id));
    return {...result, data: result.data[0]};
}

// Validate request ownership and check the card provider before taking database locks.
async function prepareBooking(obj, itemInputs, user) {
    const businessId = obj.business_id;
    const roles = await rolesIn(user.id, businessId);
    if (!MEMBERS.some((role) => roles.has(role))) throw new ForbiddenError();
    const isStaff = STAFF.some((role) => roles.has(role));

    if (!isStaff || !obj.customer_id) obj.customer_id = user.id;
    if (!(await belongsToBusiness(obj.customer_id, businessId))) throw new ForbiddenError();
    if (!isStaff) delete obj.state;

    const venue = await findRow('venues', obj.venue_id);
    if (!venue || venue.business_id !== businessId) throw new ForbiddenError();
    if (obj.payment_method_id) {
        const method = await findRow('payment_methods', obj.payment_method_id);
        if (!method || method.user_id !== obj.customer_id || method.business_id !== businessId) {
            throw new ForbiddenError();
        }
    }
    const business = await findRow('businesses', businessId);
    if (obj.payment_method_type !== 'cash') await requireNewCharge(business);

    for (const item of itemInputs) await scheduling.requireItemTargets(item, businessId);
    return {business, isStaff, isManagement: MANAGEMENT.some((role) => roles.has(role))};
}

// Use the locked catalogue for both duration and price. Management can agree an override.
function priceAndTimeItems(inputs, services, venue, isStaff) {
    return inputs.map((input) => {
        const service = services.get(input.service_id);
        if (!service) throw new ForbiddenError();
        const listedDuration = !isStaff && service.duration_in_minutes;
        const duration = listedDuration || input.duration_in_minutes || service.duration_in_minutes;
        const times = scheduling.itemTimes(input.start_at, duration, listedDuration ? undefined : input.end_at ?? undefined);
        if (!isStaff && times.start_at.getTime() < Date.now() - PAST_GRACE_MS) {
            throw new SchedulingError('Bookings can not start in the past');
        }
        return {...input, ...times, price_in_cents: service.price_in_cents ?? 0,
            business_id: venue.business_id, venue_id: venue.id};
    });
}

async function create({amount_in_cents: submittedPrice, ...obj}, itemInputs, user) {
    const {business, isStaff, isManagement} = await prepareBooking(obj, itemInputs, user);
    const message = 'Selected Venue does not have an available timeframe';

    const {booking, bookingItems} = await scheduling.transaction(async (trx) => {
        const currentBusiness = await trx('businesses').where({id: business.id}).forShare().first();
        if (currentBusiness.currency_code?.toLowerCase() !== business.currency_code?.toLowerCase()
            || currentBusiness.currency_symbol !== business.currency_symbol
            || (obj.payment_method_type !== 'cash' && currentBusiness.stripe_account_id !== business.stripe_account_id)) {
            throw new ConflictError('Payment settings changed. Please reload and review the booking price');
        }
        const {venue, services} = await scheduling.lockConfiguration(trx, business.id, obj.venue_id, itemInputs);
        const rows = priceAndTimeItems(itemInputs, services, venue, isStaff);
        const listedPrice = rows.reduce((total, item) => total + item.price_in_cents, 0);
        obj.amount_in_cents = isManagement ? submittedPrice ?? listedPrice : listedPrice;
        if (obj.payment_method_type === 'cash' && !isStaff) {
            if (listedPrice > 0) requireCash(currentBusiness);
            requireCashQuote(submittedPrice, listedPrice, currentBusiness.currency_code);
        }
        await scheduling.assertBookable(trx, venue, rows, {message});
        obj.start_at = new Date(Math.min(...rows.map((item) => item.start_at.getTime())));
        obj.end_at = new Date(Math.max(...rows.map((item) => item.end_at.getTime())));
        await requireCustomer(trx, obj.customer_id);
        const now = new Date();
        const [booking] = await trx(tableName)
            .insert({...obj, payment_due_at: paymentDue(obj), created_at: now, updated_at: now}).returning('*');
        const bookingItems = await trx('booking_items')
            .insert(rows.map((row) => ({...row, booking_id: booking.id, created_at: now, updated_at: now})))
            .returning('*');
        return {booking, bookingItems};
    }, message);

    await sendNewBooking({booking, items: bookingItems});
    const [shown] = await withPaymentState([booking]);
    return {booking: shown, bookingItems};
}

// Stored booking decides who may change it; clients never set money or ownership state.
// `items`, if given, become the services of the booking and decide its times: see replaceItems.
async function updateById(id, input, items, user) {
    const original = await requireRow(tableName, id);
    const businessId = original.business_id;
    const isStaff = await hasRole(user, businessId, STAFF);
    if (!isStaff && original.customer_id !== user.id) throw new ForbiddenError();
    requireNoCancellation(original);

    const requestedMethod = input.payment_method_type;
    const legacyMethod = requestedMethod && !['cash', 'card'].includes(requestedMethod);
    if (legacyMethod && requestedMethod !== original.payment_method_type) {
        throw new ValidationError('Payment method type must be cash or card');
    }

    let allowed = ['comments'];
    if (isStaff) allowed = [...allowed, 'venue_id', 'customer_id', 'color_code', 'state', 'start_at', 'end_at', 'payment_method_type'];
    // Somebody whose card did not work may pay at the venue instead, as if they had chosen that at first.
    else if (input.payment_method_type === 'cash') allowed.push('payment_method_type');
    const isManagement = await hasRole(user, businessId, MANAGEMENT);
    if (isManagement) allowed.push('amount_in_cents');
    if (!isStaff) items = null;
    const obj = pick(input, allowed);
    if (legacyMethod) delete obj.payment_method_type;
    // Clients send every attribute; an empty one must not blank a required column.
    for (const key of ['venue_id', 'customer_id', 'amount_in_cents', 'start_at', 'end_at', 'payment_method_type']) {
        if (obj[key] === null) delete obj[key];
    }
    if (obj.venue_id && (await findRow('venues', obj.venue_id))?.business_id !== businessId) throw new ForbiddenError();
    if (obj.customer_id && obj.customer_id !== original.customer_id
        && !(await belongsToBusiness(obj.customer_id, businessId))) {
        throw new ForbiddenError();
    }
    if (items) await requireNewTargets(original, items);
    let checkedBusiness;
    if (obj.payment_method_type && obj.payment_method_type !== original.payment_method_type) {
        checkedBusiness = await findRow('businesses', businessId);
        if (obj.payment_method_type !== 'cash') await requireNewCharge(checkedBusiness);
        else if (!isStaff && original.amount_in_cents > 0) requireCash(checkedBusiness);
        // An attempt that was given up is cancelled at Stripe; a payment is not.
        if (!original.cancelled_at) await releaseAbandoned(original, {stripeAccount: checkedBusiness.stripe_account_id});
    }

    const {before, after} = await scheduling.transaction(async (trx) => {
        // Locked, so a cancellation or another change can not slip in between.
        const current = await trx(tableName).where({id: original.id}).forUpdate().first();
        if (!isStaff && current.customer_id !== user.id) throw new ForbiddenError();
        requireNoCancellation(current);
        if (obj.payment_method_type && obj.payment_method_type !== current.payment_method_type) {
            // A resubmitted method may become a real switch while it waits on the booking lock.
            if (current.payment_method_type !== original.payment_method_type) {
                throw new ConflictError('The booking payment method changed. Reload the booking and try again');
            }
            const settings = await trx('businesses').where({id: businessId}).forShare().first();
            if (checkedBusiness.stripe_account_id !== settings.stripe_account_id
                || checkedBusiness.currency_code?.toLowerCase() !== settings.currency_code?.toLowerCase()) {
                throw new ConflictError('Payment settings changed. Reload the booking and try again');
            }
            if (obj.payment_method_type === 'card') requireCardPayments(settings);
            else if (!isStaff && current.amount_in_cents > 0) requireCash(settings);
        }
        if (obj.customer_id && obj.customer_id !== current.customer_id) {
            if (current.cancelled_at) throw new ConflictError('A cancelled booking can not be reassigned');
            if (await activePayments(current.id, {db: trx}).first('id')) {
                throw new ConflictError('A booking with a payment or cash receipt can not be reassigned');
            }
        }
        const before = await bookingState(trx, current.id);
        const changes = {...obj, updated_at: new Date()};
        delete changes.start_at;
        delete changes.end_at;
        // Clients send the price they know back; only another one was agreed anew.
        if (changes.amount_in_cents === original.amount_in_cents) delete changes.amount_in_cents;
        let difference = 0;
        if (items) {
            difference = await replaceItems(trx, current, items,
                {venueId: obj.venue_id || current.venue_id, mayRemove: isManagement});
            if (difference !== 0 && changes.amount_in_cents === undefined) {
                changes.amount_in_cents = priceWithItemChange(current, difference);
            }
        } else {
            await reschedule(trx, current, obj);
        }
        await requireSettleable(trx, current, changes, {itemPriceChanged: difference !== 0});
        await trx(tableName).where({id: current.id}).update(changes);
        const after = await bookingState(trx, current.id);
        return {before, after: {...after, booking: await finishChange(trx, before.booking, after.booking)}};
    });

    await sendChangedBooking(before, after);
    const [shown] = await withPaymentState([after.booking]);
    return {booking: shown, bookingItems: after.items};
}

// The services and people that an edit adds must belong to the business. Those already booked may have left.
async function requireNewTargets(booking, items) {
    const stored = await knex('booking_items').where({booking_id: booking.id});
    for (const {id, service_id, employee_id} of items) {
        const before = stored.find((item) => item.id === id);
        await scheduling.requireItemTargets({
            service_id: service_id === before?.service_id ? null : service_id,
            employee_id: employee_id === before?.employee_id ? null : employee_id,
        }, booking.business_id);
    }
}

// Applies a new time or venue to a booking and all of its items, or throws.
// A new start moves every item by the same amount; a new end alone resizes the last one.
async function reschedule(trx, booking, obj) {
    const changed = (value, stored) => value !== undefined && value !== stored?.getTime();
    const start = obj.start_at?.getTime();
    const end = obj.end_at?.getTime();
    const moved = changed(start, booking.start_at);
    const resized = !moved && changed(end, booking.end_at);
    const venueId = obj.venue_id || booking.venue_id;
    if (!moved && !resized && venueId === booking.venue_id) return;
    if (booking.cancelled_at) throw new ConflictError('A cancelled booking can not be rescheduled');

    const items = await trx('booking_items').where({booking_id: booking.id}).whereNull('cancelled_at').orderBy('start_at');
    if (items.length === 0) throw new SchedulingError('This booking has no booking items');
    const delta = moved ? start - items[0].start_at.getTime() : 0;
    const next = items.map((item) => ({
        ...item,
        venue_id: venueId,
        start_at: new Date(item.start_at.getTime() + delta),
        end_at: new Date(item.end_at.getTime() + delta),
    }));
    if (resized) {
        const last = next[next.length - 1];
        const minutes = (end - last.start_at.getTime()) / 60000;
        if (!Number.isInteger(minutes) || minutes <= 0) throw new SchedulingError('Incorrect booking end');
        last.end_at = new Date(end);
        last.duration_in_minutes = minutes;
    }

    const {venue} = await scheduling.lockConfiguration(trx, booking.business_id, venueId, next);
    await scheduling.assertBookable(trx, venue, next, {exceptItemIds: items.map((item) => item.id)});
    // Items moving within their own booking may overlap each other until all are written.
    await trx.raw('set constraints booking_items_no_overlap deferred');
    for (const {id, venue_id, start_at, end_at, duration_in_minutes} of next) {
        await trx('booking_items').where({id})
            .update({venue_id, start_at, end_at, duration_in_minutes, overlap_exempt: false, updated_at: new Date()});
    }
    await scheduling.syncBookingTimes(trx, booking.id);
}

module.exports = {
    getAll,
    getById,
    create,
    updateById,
    deleteById: cancelBooking,
    getAvailable,
    LIST_SORTS: SORTS,
    LIST_PAYMENTS: PAYMENTS,
};
