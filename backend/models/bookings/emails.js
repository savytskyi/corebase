// Tells the employees of a booking what happened to it. The booking is already saved when these
// run, so a mail problem must not fail the request.
const knex = require('../db');
const moment = require('moment-timezone');
const {findRow} = require('../../utils/authz');
const {sendEmail} = require('../../utils/mailer');
const {getEmberAddress} = require('../../utils/host_address');
const {logError} = require('../../utils/log');
const {zoneOf} = require('../../utils/availability');
const {emailHTMLForNewBooking, emailHTMLForUpdatedBooking, emailHTMLForCancelledBooking, emailHTMLForReassignedBooking} =
    require('../../emails/templates');

const employeesOf = (items) => [...new Set(items.map((item) => item.employee_id))];

// To `employeeIds`, about a booking as it is, or was, with `items`.
async function send(template, {booking, items}, employeeIds) {
    if (employeeIds.length === 0) return;
    try {
        const business = await findRow('businesses', booking.business_id);
        // Also a venue that has been deleted since.
        const venue = await knex('venues').where({id: booking.venue_id}).first();
        const customer = await findRow('users', booking.customer_id);
        if (!business || !venue || !customer) return;

        const services = await knex('services').whereIn('id', items.map((item) => item.service_id));
        const employees = await knex('users').whereIn('id', employeeIds).whereNull('deleted_at');
        const at = (instant, format) => moment(instant).tz(zoneOf(venue)).format(format);
        const details = {
            businessName: business.display_name,
            date: at(booking.start_at, 'dddd, MMM DD'),
            timeStart: at(booking.start_at, 'HH:mm'),
            timeEnd: at(booking.end_at, 'HH:mm'),
            services: [...new Set(services.map((service) => service.display_name))].join(', '),
            customerName: customer.full_name,
            venueName: venue.display_name,
            url: `${getEmberAddress()}/app/v1/businesses/${business.id}/bookings/${booking.id}/profile`,
        };
        for (const employee of employees) {
            await sendEmail(template(employee.email, details))
                .catch((err) => logError('Booking email failed', err));
        }
    } catch (err) {
        logError('Booking email failed', err);
    }
}

const sendNewBooking = (state) => send(emailHTMLForNewBooking, state, employeesOf(state.items));
const sendCancelledBooking = (state) => send(emailHTMLForCancelledBooking, state, employeesOf(state.items));

// The booking with its active items, to compare it before and after a change. Within the
// transaction of that change, so that it is exactly what was changed.
async function bookingState(trx, bookingId) {
    return {
        booking: await trx('bookings').where({id: bookingId}).first(),
        items: await trx('booking_items').where({booking_id: bookingId}).whereNull('cancelled_at').orderBy('start_at'),
    };
}

// Whoever is on the booking now hears of the change, whoever has just been put on it of a new
// booking, and whoever is not on it any more what they need not do.
async function sendChangedBooking(before, after) {
    const [previous, present] = [employeesOf(before.items), employeesOf(after.items)];
    await send(emailHTMLForReassignedBooking, before, previous.filter((id) => !present.includes(id)));
    await send(emailHTMLForNewBooking, after, present.filter((id) => !previous.includes(id)));
    await send(emailHTMLForUpdatedBooking, after, present.filter((id) => previous.includes(id)));
}

module.exports = {bookingState, sendNewBooking, sendChangedBooking, sendCancelledBooking};
