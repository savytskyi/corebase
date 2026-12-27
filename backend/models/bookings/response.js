const knex = require('../db');
const {userView} = require('../../utils/visibility');
const {objectToEmber, arrayToEmber, sideload} = require('../ember');
const {addAllBookingItemRelations} = require('../booking_items');
const {paymentState} = require('./payments');

// Preserves the existing sideloaded read format for both booking endpoints.
async function hydrateBookings(emberObjects, level = 'public') {
    const ids = emberObjects.map((obj) => obj.id);
    const customers = await knex('users').whereIn('id', emberObjects.map((obj) => obj.attributes.customer_id));
    const venues = await knex('venues').whereIn('id', emberObjects.map((obj) => obj.attributes.venue_id));
    const reviews = await knex('reviews').whereIn('booking_id', ids).whereNull('deleted_at');
    const transactions = await knex('transactions').whereIn('booking_id', ids);
    const items = await addAllBookingItemRelations(
        arrayToEmber(await knex('booking_items').whereIn('booking_id', ids), 'booking_item'), level);

    const result = {data: emberObjects, included: []};
    for (const obj of emberObjects) {
        const {id, customer_id, venue_id} = obj.attributes;
        const payments = transactions.filter((row) => row.booking_id === id);
        obj.attributes.payment_state = paymentState(obj.attributes, payments);
        obj.relationships = {};
        const customer = customers.find((user) => user.id === customer_id);
        if (customer) sideload(result, obj, 'customer', objectToEmber(userView(customer, level), 'user'));
        const venue = venues.find((row) => row.id === venue_id);
        if (venue) sideload(result, obj, 'venue', objectToEmber(venue, 'venue'));
        const review = reviews.find((row) => row.booking_id === id);
        if (review) sideload(result, obj, 'review', objectToEmber(review, 'review'));
        sideload(result, obj, 'transactions', arrayToEmber(payments, 'transaction'));

        const ownItems = items.filter((item) => item.attributes.booking_id === id);
        for (const {relationships: {service, employee}} of ownItems) {
            result.included.push(...[service, employee].filter(Boolean).map(({data}) => data));
        }
        sideload(result, obj, 'booking-items', ownItems);
    }
    return result;
}

module.exports = {hydrateBookings};
