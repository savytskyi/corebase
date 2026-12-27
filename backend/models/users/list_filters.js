// The filters of the customer list by visits, spending and birthday.
const knex = require('../db');
const {ValidationError} = require('../../utils/errors');

const CONDITIONS = ['=', '<', '>'];

function daysAgo(value) {
    const days = Number(value);
    if (!/\S/.test(value) || !Number.isInteger(days) || days < 0 || days > 36500) {
        throw new ValidationError('Visit filters expect a whole number of days');
    }
    return knex.raw('current_date - ?::integer', [days]);
}

function amount(value) {
    const number = Number(value);
    if (/\S/.test(value) && Math.abs(number) <= 1e12) return number; // false for anything that is not a number
    throw new ValidationError('Customer filters expect a number');
}

function date(value) {
    const isDate = /^\d{4}-\d{2}-\d{2}$/.test(value) && new Date(`${value}T00:00:00Z`).toJSON()?.startsWith(value);
    if (!isDate) throw new ValidationError('The birthday filter expects a date such as 1990-12-31');
    return value;
}

// A visit is a booking whose time has come. Cancelled bookings are not joined at all.
const visits = 'filter (where bookings.start_at <= now())';
const birthdate = {expression: 'users.birthdate', value: date};
const FILTERS = {
    bookings: {expression: 'count(bookings.id)', value: (v) => Math.floor(amount(v))},
    spendings: {expression: 'coalesce(sum(bookings.amount_in_cents), 0)', value: (v) => Math.round(amount(v) * 100)},
    // Whole days: somebody was here "5 days ago" whatever the time was.
    first_visit: {expression: `(min(bookings.start_at) ${visits})::date`, value: daysAgo},
    last_visit: {expression: `(max(bookings.start_at) ${visits})::date`, value: daysAgo},
    birthdate,
    birthday: birthdate, // its former name
};

// The members of a business that match, each with the figures the list shows, as a query. Only
// visits to this business count: what someone does elsewhere is not its concern.
// A filter that is not understood is refused: ignoring it would select everybody.
function matchingMembers(businessId, filter) {
    const query = knex('users')
        .select('users.id')
        .count('bookings.id', {as: 'bookings_count'})
        .sum('bookings.amount_in_cents', {as: 'spendings_in_cents'})
        .min('bookings.start_at', {as: 'first_booking_date'})
        .max('bookings.start_at', {as: 'last_booking_date'})
        .leftJoin('bookings', (join) => join.on('users.id', 'bookings.customer_id')
            .andOnVal('bookings.business_id', businessId).andOnNull('bookings.cancelled_at'))
        .groupBy('users.id')
        .whereNull('users.deleted_at')
        .whereIn('users.id', knex('user_businesses').select('user_id').where({business_id: businessId, enabled: true}));

    for (const [name, {condition, value}] of Object.entries(filter)) {
        if (!Object.hasOwn(FILTERS, name)) throw new ValidationError(`Unknown customer filter: ${name}`);
        if (!CONDITIONS.includes(condition) || typeof value !== 'string') {
            throw new ValidationError('Customer filters expect a condition (=, < or >) and a value');
        }
        query.havingRaw(`${FILTERS[name].expression} ${condition} ?`, [FILTERS[name].value(value)]);
    }
    return query;
}

module.exports = {matchingMembers};
