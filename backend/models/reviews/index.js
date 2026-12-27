const knex = require('../db');
const {MANAGEMENT, MEMBERS, hasRole, rolesIn, requireRole, findRow, requireRow, pick, belongsToBusiness} = require('../../utils/authz');
const {ForbiddenError, ConflictError, NotFoundError, ValidationError} = require('../../utils/errors');
const {userView} = require('../../utils/visibility');
const tableName = 'reviews';
const emberModelName = 'review';
const {objectToEmber, arrayToEmber, sideload} = require('../ember');

// Reviews are public, bookings are not.
const BOOKING_FIELDS = ['id', 'business_id', 'venue_id', 'customer_id', 'start_at', 'end_at'];

async function addAllReviewRelations(emberObjects) {
    const attributes = emberObjects.map((obj) => obj.attributes);
    const bookingIds = attributes.map((review) => review.booking_id);
    const customers = await knex('users').whereIn('id', attributes.map((review) => review.customer_id));
    const venues = await knex('venues').whereIn('id', attributes.map((review) => review.venue_id));
    const bookings = await knex('bookings').whereIn('id', bookingIds);
    const items = await knex('booking_items').whereIn('booking_id', bookingIds);
    const employees = await knex('users').whereIn('id', items.map((item) => item.employee_id));
    const services = await knex('services').whereIn('id', items.map((item) => item.service_id));

    const result = {data: emberObjects, included: []};
    for (const obj of emberObjects) {
        const {customer_id, venue_id, booking_id} = obj.attributes;
        const ownItems = items.filter((item) => item.booking_id === booking_id);
        obj.relationships = {};
        const customer = customers.find(({id}) => id === customer_id);
        if (customer) sideload(result, obj, 'customer', objectToEmber(userView(customer, 'public'), 'user'));
        const workers = employees.filter(({id}) => ownItems.some((item) => item.employee_id === id));
        sideload(result, obj, 'employees', arrayToEmber(workers.map((user) => userView(user, 'public')), 'user'));
        const venue = venues.find(({id}) => id === venue_id);
        if (venue) sideload(result, obj, 'venue', objectToEmber(venue, 'venue'));
        sideload(result, obj, 'services',
            arrayToEmber(services.filter(({id}) => ownItems.some((item) => item.service_id === id)), 'service'));
        const booking = bookings.find(({id}) => id === booking_id);
        if (booking) sideload(result, obj, 'booking', objectToEmber(pick(booking, BOOKING_FIELDS), 'booking'));
    }
    return result;
}

// Reviews are public. `filter` holds the columns to match, such as {venue_id: 1}. What a
// customer thinks of every business they go to is only for themselves.
async function getAll({customer_id, service_id, employee_id, venue_id, ...filter}, viewer) {
    if (!service_id && !employee_id && !venue_id && Object.keys(filter).length === 0 && customer_id !== viewer?.id) throw new ValidationError('Business id is required');
    const query = knex(tableName).whereNull('deleted_at').where(filter);
    if (customer_id) query.where({customer_id});
    if (service_id || employee_id) {
        // Match the service and employee on the same item, scoped to the review's business.
        const items = knex('booking_items').whereColumn('booking_items.booking_id', 'reviews.booking_id')
            .whereColumn('booking_items.business_id', 'reviews.business_id');
        if (venue_id) items.where({venue_id});
        if (service_id) items.where({service_id});
        if (employee_id) items.where({employee_id});
        query.whereExists(items);
    } else if (venue_id) {
        query.where({venue_id});
    }
    return addAllReviewRelations(arrayToEmber(await query.orderBy('id'), emberModelName));
}

// Null for people outside the business, as if there were none.
async function getById(id, user) {
    const review = await findRow(tableName, id);
    if (!review || review.deleted_at || !(await hasRole(user, review.business_id, MEMBERS))) return null;
    const result = await addAllReviewRelations([objectToEmber(review, emberModelName)]);
    return {...result, data: result.data[0]};
}

async function create(attributes, user) {
    const {business_id: businessId, booking_id, employee_id, service_id, venue_id} = attributes;
    return knex.transaction(async (trx) => {
        const booking = await trx('bookings').where({id: booking_id}).forShare().first();
        if (!booking) throw new NotFoundError();
        const roles = await rolesIn(user.id, businessId, trx);
        const manages = MANAGEMENT.some((role) => roles.has(role));
        if (booking.business_id !== businessId || (!manages && booking.customer_id !== user.id)) throw new ForbiddenError();
        if (booking.cancelled_at) throw new ConflictError('A cancelled booking can not be reviewed');
        if (!booking.end_at || booking.end_at > new Date()) {
            throw new ConflictError('A booking can be reviewed once the appointment is over');
        }
        if (venue_id !== null && venue_id !== undefined && venue_id !== booking.venue_id) {
            throw new ValidationError('The review venue must match the appointment');
        }
        // Match a booked service and employee together, even if they have since left the catalogue or staff.
        const item = await trx('booking_items as item')
            .join('venues as venue', 'venue.id', 'item.venue_id')
            .join('services as service', 'service.id', 'item.service_id')
            .where({'item.booking_id': booking_id, 'item.business_id': businessId, 'item.venue_id': booking.venue_id,
                'item.employee_id': employee_id, 'item.service_id': service_id,
                'venue.business_id': businessId, 'service.business_id': businessId})
            .whereNull('item.cancelled_at').first('item.id');
        if (!item) throw new ValidationError('The review service and employee must match a booked item');

        // Management may record a review on behalf of a customer of this business.
        const customerId = (manages && attributes.customer_id) || user.id;
        if (![user.id, booking.customer_id].includes(customerId) && !(await belongsToBusiness(customerId, businessId, trx))) {
            throw new ForbiddenError();
        }
        const now = new Date();
        const [review] = await trx(tableName).insert({...attributes, venue_id: booking.venue_id,
            customer_id: customerId, created_at: now, updated_at: now})
            .onConflict(trx.raw('(booking_id) where deleted_at is null and not duplicate_exempt')).ignore().returning('*');
        if (!review) throw new ConflictError('This booking already has a review');
        return review;
    });
}

// Its author may change a review, and so may management.
async function requireEditable(id, user) {
    const review = await requireRow(tableName, id);
    if (review.deleted_at) throw new NotFoundError();
    if (review.customer_id !== user.id) await requireRole(user, review.business_id, MANAGEMENT);
    return review;
}

async function updateById(id, changes, user) {
    const review = await requireEditable(id, user);
    // Reviews from before ratings were checked need a proper one with their next change.
    const rating = changes.rating ?? review.rating;
    if (!(rating >= 1 && rating <= 5)) throw new ValidationError('Rating must be 1 to 5');
    const [updated] = await knex(tableName).update({...changes, updated_at: new Date()}).where({id: review.id}).returning('*');
    return updated;
}

async function deleteById(id, user) {
    const review = await requireEditable(id, user);
    await knex(tableName).update({deleted_at: new Date()}).where({id: review.id});
}

module.exports = {
    getAll,
    getById,
    create,
    updateById,
    deleteById
};
