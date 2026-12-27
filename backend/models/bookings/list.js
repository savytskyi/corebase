// The filters and the order of the list of bookings.
const knex = require('../db');
const moment = require('moment-timezone');
const {DATE, zoneOf, addDays} = require('../../utils/availability');
const {paginate} = require('../../utils/pagination');
const {LIST_FILTERS: PAYMENTS} = require('./payments');

const items = () => knex('booking_items').whereRaw('booking_items.booking_id = bookings.id');
// The first item names the service and the employee of a booking.
const ofFirstItem = (table, column, name) => `(select lower(${table}.${name}) from booking_items i
    join ${table} on ${table}.id = i.${column} where i.booking_id = bookings.id order by i.start_at, i.id limit 1)`;
const SORTS = {
    date: 'bookings.start_at',
    venue: '(select lower(display_name) from venues where venues.id = bookings.venue_id)',
    customer: '(select lower(full_name) from users where users.id = bookings.customer_id)',
    service: ofFirstItem('services', 'service_id', 'display_name'),
    employee: ofFirstItem('users', 'employee_id', 'full_name'),
};

// Bookings that start on a calendar day, which is another period in every time zone: each booking
// counts with the zone of its own venue.
async function startingOn(query, businessId, date) {
    const venues = await knex('venues').where({business_id: businessId}).select('id', 'timezone_name');
    const zones = Map.groupBy(venues, zoneOf);
    const midnight = (day, zone) => moment.tz(day, DATE, zone).toDate();
    query.where((either) => {
        either.whereRaw('false');
        for (const [zone, group] of zones) {
            either.orWhere((q) => q.whereIn('bookings.venue_id', group.map(({id}) => id))
                .where('bookings.start_at', '>=', midnight(date, zone))
                .where('bookings.start_at', '<', midnight(addDays(date, 1), zone)));
        }
    });
}

// `reviewable`: finished, not cancelled, and without a review.
// `date` is a day at the venue. `start_from` and `end_to` limit the list to bookings within a period.
// `end_from` leaves out what is over by then: with `end_to` it splits a list in two.
async function listBookings(businessId, {venue_id, customer_id, service_id, employee_id, payment, date, start_from, end_from, end_to,
    reviewable, sort, order, page, page_size}) {
    const query = knex('bookings').select('bookings.*').where({'bookings.business_id': businessId});
    if (venue_id) query.where({venue_id});
    if (customer_id) query.where({customer_id});
    if (service_id) query.whereExists(items().where({service_id}));
    if (employee_id) query.whereExists(items().where({employee_id}));
    if (payment) PAYMENTS[payment](query);
    if (date) await startingOn(query, businessId, date);
    if (start_from) query.where('bookings.start_at', '>=', start_from);
    if (end_from) query.where('bookings.end_at', '>', end_from);
    if (end_to) query.where('bookings.end_at', '<=', end_to);
    if (reviewable) {
        query.whereNull('bookings.cancelled_at').where('bookings.end_at', '<=', new Date())
            .whereNotExists(knex('reviews').whereRaw('reviews.booking_id = bookings.id').whereNull('deleted_at'));
    }
    // Bookings without a value come first, as they would in a list that is sorted by the client.
    const direction = order === 'asc' ? 'asc nulls first' : 'desc nulls last';
    query.orderByRaw(`${SORTS[sort]} ${direction}, bookings.start_at ${direction}, bookings.id ${order}`);
    return paginate(query, {page, page_size});
}

module.exports = {listBookings, SORTS: Object.keys(SORTS), PAYMENTS: Object.keys(PAYMENTS)};
