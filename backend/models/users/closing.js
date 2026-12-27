// Closing one's own account.
//
// What is still to come is cancelled first, exactly as if the customer had cancelled each booking:
// card payments are refunded and the time is free again. If that fails, such as when Stripe can not
// be reached, the account stays, and closing it can be tried again. Appointments that have started
// are history and stay as they are. So do the appointments that somebody was to carry out: they
// belong to other customers, and the business gives them to a colleague.
const knex = require('../db');
const {ConflictError} = require('../../utils/errors');
const {cancelBooking, upcomingOf} = require('../bookings/cancel');
const {lockEmployees} = require('../bookings/scheduling');

const MAX_TRIES = 5;
const retired = (value) => (value === null || value === undefined ? null : `deleted_${value}`);

// Whether the account is closed now. It is not if there is something to cancel.
async function close(trx, id) {
    // Bookings share a lock on their customer (requireCustomer in ../bookings/hold.js): each one
    // is either seen here, or sees that the account is gone.
    await lockEmployees(trx, [id]);
    const user = await trx('users').where({id}).forUpdate().first();
    if (user.deleted_at) return true;
    if (await upcomingOf(trx, id).first('id')) return false;
    await trx('user_businesses').del().where({user_id: id});
    await trx('bearer_tokens').del().where({user_id: id});
    // Their phone must not go on receiving messages.
    await trx('device_tokens').del().where({user_id: id});
    await trx('users').where({id}).update({deleted_at: new Date(),
        email: retired(user.email), phone_number: retired(user.phone_number)});
    return true;
}

async function closeAccount(user) {
    for (let i = 0; i < MAX_TRIES; i++) {
        for (const {id} of await upcomingOf(knex, user.id)) await cancelBooking(id, user);
        if (await knex.transaction((trx) => close(trx, user.id))) return;
    }
    throw new ConflictError('Your bookings are being changed right now. Please try again');
}

module.exports = {closeAccount};
