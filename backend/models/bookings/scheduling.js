// The one definition of "free" used both to offer times and to accept bookings.
// Every function takes the knex instance or transaction to read with.
const moment = require('moment-timezone');
const knex = require('../db');
const {STAFF, findRow, hasRole, requireRole, toId} = require('../../utils/authz');
const time = require('../../utils/availability');
const {ValidationError, NotFoundError, ConflictError, ForbiddenError} = require('../../utils/errors');

const DEFAULT_DAYS = 101;
const MAX_DAYS = 366;
// Advisory lock namespace ("book"), with the employee id as the second key.
const LOCK_SPACE = 0x626f6f6b;
const NOT_AVAILABLE = 'Selected Employee does not have an available timeframe';

// Times that make no sense: the request is wrong.
class SchedulingError extends ValidationError {}

// Times that are taken, or outside working hours.
const notAvailable = (message = NOT_AVAILABLE) => new ConflictError(message);

// A shift alone does not grant an assignment. The owner needs a venue link too.
async function staffAt(db, venue, employeeIds) {
    const assigned = await db('user_venues as uv')
        .join('users as u', 'u.id', 'uv.user_id')
        .join('businesses as b', 'b.id', 'uv.business_id')
        .where({'uv.business_id': venue.business_id, 'uv.venue_id': venue.id, 'uv.enabled': true})
        .whereNull('u.deleted_at').whereNull('b.deleted_at')
        .where((eligible) => eligible.whereColumn('b.user_id', 'u.id')
            .orWhereExists(db('user_businesses as ub').whereColumn('ub.user_id', 'u.id')
                .whereColumn('ub.business_id', 'b.id').where('ub.enabled', true)
                .where((roles) => STAFF.forEach((role) => roles.orWhere(`ub.is_${role}`, true)))))
        .modify((q) => employeeIds && q.whereIn('uv.user_id', employeeIds))
        .pluck('uv.user_id');
    const links = await db('user_services as us')
        .join('service_venues as sv', 'sv.service_id', 'us.service_id')
        .join('services as s', 's.id', 'us.service_id')
        .where({'us.business_id': venue.business_id, 'us.enabled': true,
            'sv.business_id': venue.business_id, 'sv.enabled': true, 'sv.venue_id': venue.id,
            's.business_id': venue.business_id})
        .whereIn('us.employee_id', assigned)
        .whereNull('s.deleted_at')
        .select('us.employee_id', 'us.service_id');
    const services = new Map();
    for (const link of links) {
        if (!services.has(link.employee_id)) services.set(link.employee_id, new Set());
        services.get(link.employee_id).add(link.service_id);
    }
    const schedules = await db('employee_schedules')
        .where({business_id: venue.business_id, venue_id: venue.id})
        .whereIn('employee_id', [...services.keys()])
        .whereNull('deleted_at');
    return {schedules, services};
}

// Booked time per employee between two instants, at any venue: a person is in one place at a time.
async function busyTimes(db, employeeIds, from, to, exceptItemIds = []) {
    const rows = await db('booking_items')
        .whereIn('employee_id', employeeIds)
        .whereNull('cancelled_at')
        .where('start_at', '<', new Date(to))
        .where('end_at', '>', new Date(from))
        .whereNotIn('id', exceptItemIds)
        .select('employee_id', 'start_at', 'end_at');
    const busy = new Map(employeeIds.map((id) => [id, []]));
    for (const row of rows) busy.get(row.employee_id).push([row.start_at.getTime(), row.end_at.getTime()]);
    return busy;
}

// When an employee works at the venue on a date: their shifts, within the venue's opening
// hours. A venue that never set opening hours does not restrict anyone.
function workingTimes(venue, schedules, date, zone) {
    const shifts = time.merge(schedules.flatMap((s) => time.dayIntervals(s, date, zone)));
    return time.hasHours(venue) ? time.intersect(shifts, time.dayIntervals(venue, date, zone)) : shifts;
}

// A request value: a calendar date at the venue, or an instant.
function venueDate(value, zone) {
    if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
        if (moment.utc(value, time.DATE, true).isValid()) return value;
    } else {
        const instant = new Date(value);
        if (!Number.isNaN(instant.getTime())) return moment.tz(instant, zone).format(time.DATE);
    }
    throw new SchedulingError('Incorrect date');
}

async function venueOfRequest(businessId, venueId) {
    let venue;
    if (venueId !== null && venueId !== undefined) {
        venue = await findRow('venues', venueId);
        if (!venue || venue.deleted_at || venue.business_id !== businessId) {
            throw new NotFoundError('Venue not found');
        }
    } else {
        const venues = await knex('venues').where({business_id: businessId}).whereNull('deleted_at').limit(2);
        if (venues.length !== 1) throw new SchedulingError('Venue is not selected');
        [venue] = venues;
    }
    return venue;
}

// The items of a booking that staff are about to move: its own time is free to it.
async function itemsBeingMoved(user, businessId, bookingId) {
    if (!bookingId) return [];
    await requireRole(user, businessId, STAFF);
    return knex('booking_items').where({booking_id: bookingId, business_id: businessId}).pluck('id');
}

// Free times per day and employee, in the shape the web and mobile apps read.
async function getAvailable(user, businessId, venueId, employeeId, startDate, endDate, exceptBookingId) {
    const venue = await venueOfRequest(businessId, venueId);
    const exceptItemIds = await itemsBeingMoved(user, businessId, exceptBookingId);
    const zone = time.zoneOf(venue);
    const first = startDate ? venueDate(startDate, zone) : moment().tz(zone).format(time.DATE);
    const last = endDate ? venueDate(endDate, zone) : time.addDays(first, DEFAULT_DAYS);
    const days = moment.utc(last).diff(moment.utc(first), 'days') + 1;
    if (days < 1 || days > MAX_DAYS) {
        throw new SchedulingError(`The date range must be between 1 and ${MAX_DAYS} days`);
    }

    const only = employeeId === null || employeeId === undefined ? null : [employeeId];
    const {schedules, services} = await staffAt(knex, venue, only);
    const byEmployee = new Map();
    for (const schedule of schedules) {
        if (!byEmployee.has(schedule.employee_id)) byEmployee.set(schedule.employee_id, []);
        byEmployee.get(schedule.employee_id).push(schedule);
    }
    // A day of padding on both sides covers every time zone offset.
    const busy = await busyTimes(knex, [...byEmployee.keys()],
        Date.parse(time.addDays(first, -1)), Date.parse(time.addDays(last, 2)), exceptItemIds);

    // Reuse each employee's ordered intervals for every day in the range.
    for (const [id, intervals] of busy) busy.set(id, time.merge(intervals));

    const result = [];
    for (let i = 0; i < days; i++) {
        const date = time.addDays(first, i);
        const day = {date, dayOfWeek: time.weekday(date), venues: {}, businessHasAvailableEmployee: false};
        for (const [id, rows] of byEmployee) {
            const free = time.subtractMerged(workingTimes(venue, rows, date, zone), busy.get(id));
            day.venues[venue.id] ||= {employee: {}, venueHasAvailableEmployee: false};
            const entry = day.venues[venue.id];
            entry.employee[id] = {
                availableTimes: free.map(([start, end]) => ({startAt: new Date(start), endAt: new Date(end), userId: id})),
                services: [...(services.get(id) || [])],
            };
            if (free.length > 0) {
                // The clients expect this flag next to the employee ids.
                entry.employee.employeeHasAvailableTimeframes = true;
                entry.venueHasAvailableEmployee = true;
                day.businessHasAvailableEmployee = true;
            }
        }
        result.push(day);
    }
    return result;
}

// Holds, until the transaction ends, the right to change these employees' calendars.
// Sorted, so that two requests for the same people can not deadlock.
async function lockEmployees(trx, employeeIds) {
    for (const id of [...new Set(employeeIds.map(toId))].sort((a, b) => a - b)) {
        await trx.raw('select pg_advisory_xact_lock(?, ?)', [LOCK_SPACE, id]);
    }
}

async function lockVenue(trx, businessId, venueId) {
    const venue = await trx('venues').where({id: venueId, business_id: businessId}).forShare().first();
    if (!venue || venue.deleted_at) throw new NotFoundError('Venue not found');
    return venue;
}

async function lockServices(trx, businessId, serviceIds) {
    const services = await trx('services').where({business_id: businessId})
        .whereIn('id', serviceIds).orderBy('id').forShare();
    return new Map(services.map((service) => [service.id, service]));
}

// Keep the configuration used to accept the appointment stable until commit.
async function lockConfiguration(trx, businessId, venueId, items, otherServiceIds = []) {
    await lockEmployees(trx, items.map((item) => item.employee_id));
    const venue = await lockVenue(trx, businessId, venueId);
    const services = await lockServices(trx, businessId, [...items.map((item) => item.service_id), ...otherServiceIds]);
    return {venue, services};
}

// Throws unless all items can be booked together. Call with the configuration locked, and
// exceptItemIds naming the stored rows that these items are about to replace.
async function assertBookable(trx, venue, items, {exceptItemIds = [], message} = {}) {
    const zone = time.zoneOf(venue);
    const ids = [...new Set(items.map((item) => toId(item.employee_id)))];
    const {schedules, services} = await staffAt(trx, venue, ids);
    const spans = items.map((item) => [new Date(item.start_at).getTime(), new Date(item.end_at).getTime()]);
    if (spans.some(([start, end]) => !(end > start))) throw new SchedulingError('A booking must end after it starts');
    const busy = await busyTimes(trx, ids, Math.min(...spans.map((s) => s[0])), Math.max(...spans.map((s) => s[1])),
        exceptItemIds);

    items.forEach((item, i) => {
        const id = toId(item.employee_id);
        const span = spans[i];
        const date = moment.tz(span[0], zone).format(time.DATE);
        const working = workingTimes(venue, schedules.filter((s) => s.employee_id === id), date, zone);
        if (!services.get(id)?.has(toId(item.service_id))
            || !time.contains(working, span)
            || busy.get(id).some((other) => time.overlaps(other, span))) {
            throw notAvailable(message);
        }
        busy.get(id).push(span);
    });
}

// Makes a booking span exactly its live items.
async function syncBookingTimes(trx, bookingId) {
    const span = await trx('booking_items').where({booking_id: bookingId}).whereNull('cancelled_at')
        .min('start_at as start_at').max('end_at as end_at').first();
    if (span?.start_at) {
        await trx('bookings').where({id: bookingId}).update({...span, updated_at: new Date()});
    }
}

// A transaction in which a violation of the database's overlap guard reads like any refusal.
async function transaction(run, message) {
    try {
        return await knex.transaction(run);
    } catch (err) {
        if (err.constraint === 'booking_items_no_overlap') throw notAvailable(message);
        throw err;
    }
}

// New targets must belong to the business. Edits can omit unchanged legacy targets.
async function requireItemTargets({service_id, employee_id}, businessId) {
    const service = service_id ? await findRow('services', service_id) : null;
    if (service_id && service?.business_id !== businessId) throw new ForbiddenError();
    if (employee_id && !(await hasRole({id: employee_id}, businessId, STAFF))) throw new ForbiddenError();
}

function itemTimes(startAt, duration, endAt) {
    const start = new Date(startAt);
    const minutes = endAt === undefined ? Number(duration) : (new Date(endAt) - start) / 60000;
    if (!startAt || Number.isNaN(start.getTime()) || !Number.isInteger(minutes) || minutes <= 0 || minutes > 24 * 60) {
        throw new SchedulingError('Incorrect booking time or duration');
    }
    return {start_at: start, end_at: new Date(start.getTime() + minutes * 60000), duration_in_minutes: minutes};
}

module.exports = {
    SchedulingError,
    getAvailable,
    lockEmployees,
    lockServices,
    lockConfiguration,
    assertBookable,
    syncBookingTimes,
    transaction,
    requireItemTargets,
    itemTimes,
};
