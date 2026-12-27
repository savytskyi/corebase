'use strict';
// A bookable business: one venue, two services, two employees who work every day.
const h = require('../security/harness');
const moment = require('moment-timezone');

const DAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];

// hours(['09:00', '12:00'], ['13:00', '17:00']) for every weekday (up to 3 ranges).
function hours(...ranges) {
    const row = {};
    for (const day of DAYS) {
        for (let i = 0; i < 3; i++) {
            row[`${day}${i + 1}_start`] = ranges[i]?.[0] ?? null;
            row[`${day}${i + 1}_end`] = ranges[i]?.[1] ?? null;
        }
    }
    return row;
}

async function addVenue(w, extra = {}) {
    const venue = await h.insert('venues', {business_id: w.business.id, display_name: 'Second venue',
        address1: '2 Test St', city: 'Test', country: 'US', zip: '00000', timezone_name: w.zone, ...extra});
    for (const employee of [w.employee, w.manager]) {
        await h.insert('user_venues', {business_id: w.business.id, user_id: employee.id, venue_id: venue.id});
    }
    for (const service of [w.service, w.short]) {
        await h.knex('service_venues').insert({business_id: w.business.id, venue_id: venue.id, service_id: service.id});
    }
    return venue;
}

async function addSchedule(w, employee, venue, ...ranges) {
    return h.insert('employee_schedules', {business_id: w.business.id, venue_id: venue.id, employee_id: employee.id,
        ...hours(...ranges)});
}

async function world({zone = 'UTC', shifts = [['09:00', '17:00']]} = {}) {
    const {a, b} = await h.seed();
    // The generic seed books tomorrow; these tests start from an empty calendar.
    await h.knex.raw('delete from transactions; delete from booking_items; delete from bookings');
    const w = {...a, other: b, zone};
    await h.knex('venues').where({id: a.venue.id}).update({timezone_name: zone});
    w.short = await h.insert('services', {business_id: a.business.id, display_name: 'Trim', description: 'd',
        price_in_cents: 1500, duration_in_minutes: 30});
    for (const service of [a.service, w.short]) {
        await h.knex('service_venues').insert({business_id: a.business.id, venue_id: a.venue.id, service_id: service.id});
    }
    for (const employee of [a.employee, a.manager]) {
        await h.insert('user_venues', {business_id: a.business.id, user_id: employee.id, venue_id: a.venue.id});
        for (const service of [a.service, w.short]) {
            await h.knex('user_services').insert({business_id: a.business.id, employee_id: employee.id, service_id: service.id});
        }
    }
    await addSchedule(w, a.employee, a.venue, ...shifts);
    return w;
}

// A calendar day at least `days` ahead, as YYYY-MM-DD.
const day = (days = 7) => moment.utc().add(days, 'days').format('YYYY-MM-DD');

// The instant of a wall clock time in a zone.
const at = (date, time, zone = 'UTC') => moment.tz(`${date} ${time}`, 'YYYY-MM-DD HH:mm', zone).toISOString();

const plus = (iso, minutes) => new Date(new Date(iso).getTime() + minutes * 60000).toISOString();

function itemAttributes(w, start, {service = w.service, employee = w.employee, minutes, ...extra} = {}) {
    minutes = minutes ?? service.duration_in_minutes;
    return {service_id: service.id, employee_id: employee.id, duration_in_minutes: minutes,
        start_at: start, end_at: plus(start, minutes), ...extra};
}

function book(w, start, {actor = w.customer, venue = w.venue, items, attributes = {}, ...item} = {}) {
    const list = items || [itemAttributes(w, start, item)];
    return h.api('POST', '/bookings', {token: actor.token, body: {data: {
        attributes: {business_id: w.business.id, venue_id: venue.id, payment_method_type: 'cash',
            start_at: list[0].start_at, end_at: list[list.length - 1].end_at, ...attributes},
        booking_items: list.map((entry) => ({data: {attributes: entry}})),
    }}});
}

function patch(actor, url, attributes) {
    return h.api('PATCH', url, {token: actor.token, body: {data: {attributes}}});
}

async function available(w, date, {venue = w.venue, employee = w.employee, query = ''} = {}) {
    const res = await h.api('GET', `/bookings/get/available?business_id=${w.business.id}&venue_id=${venue.id}`
        + `&start_date=${date}&end_date=${date}${query}`);
    if (res.status !== 200) throw new Error(`availability ${res.status} ${res.text.slice(0, 300)}`);
    const entry = res.body.data.find((d) => d.date === date);
    const times = entry.venues[venue.id]?.employee[employee.id]?.availableTimes || [];
    return times.map((t) => [t.startAt, t.endAt]);
}

// Every pair of live items of one employee that overlaps. Must always be empty.
async function overlaps() {
    const {rows} = await h.knex.raw(`select a.id as first, b.id as second from booking_items a
        join booking_items b on a.employee_id = b.employee_id and a.id < b.id
        and a.start_at < b.end_at and a.end_at > b.start_at
        where a.cancelled_at is null and b.cancelled_at is null`);
    return rows;
}

module.exports = {h, moment, DAYS, hours, world, addVenue, addSchedule, day, at, plus, itemAttributes, book, patch, available, overlaps};
