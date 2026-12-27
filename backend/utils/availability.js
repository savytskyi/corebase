// Pure time arithmetic for bookings: no database access.
// An interval is [start, end) in epoch milliseconds, so back to back ones don't overlap.
const moment = require('moment-timezone');

const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const DATE = 'YYYY-MM-DD';

function zoneOf(venue) {
    return venue?.timezone_name && moment.tz.zone(venue.timezone_name) ? venue.timezone_name : 'UTC';
}

const weekday = (date) => moment.utc(date, DATE).day();
const addDays = (date, days) => moment.utc(date, DATE).add(days, 'days').format(DATE);

// Whether the row has any working hours at all, on any day.
function hasHours(row) {
    return WEEKDAYS.some((day) => [1, 2, 3].some((n) => row[`${day}${n}_start`] && row[`${day}${n}_end`]));
}

// The working periods of a venue or schedule row on one calendar date in the venue's zone.
// Wall clock times become instants here, so a shift across a clock change keeps its real length.
function dayIntervals(row, date, zone) {
    const day = WEEKDAYS[weekday(date)];
    const instant = (onDate, time) => moment.tz(`${onDate} ${time}`, 'YYYY-MM-DD HH:mm:ss', zone).valueOf();
    const result = [];
    for (const n of [1, 2, 3]) {
        const from = row[`${day}${n}_start`];
        const to = row[`${day}${n}_end`];
        if (!from || !to) continue;
        const start = instant(date, from);
        // An end of 00:00 is the midnight that closes the day.
        const end = /^0?0:00(?::00)?$/.test(to) ? instant(addDays(date, 1), to) : instant(date, to);
        if (end > start) result.push([start, end]);
    }
    return result;
}

// Sorted, with touching and overlapping intervals joined.
function merge(intervals) {
    const result = [];
    for (const [start, end] of [...intervals].sort((a, b) => a[0] - b[0])) {
        const last = result[result.length - 1];
        if (last && start <= last[1]) last[1] = Math.max(last[1], end);
        else result.push([start, end]);
    }
    return result;
}

function intersect(first, second) {
    const result = [];
    for (const [a, b] of first) {
        for (const [c, d] of second) {
            if (Math.max(a, c) < Math.min(b, d)) result.push([Math.max(a, c), Math.min(b, d)]);
        }
    }
    return merge(result);
}

function subtract(free, busy) {
    let result = free;
    for (const [from, to] of busy) {
        result = result.flatMap(([start, end]) => {
            if (to <= start || from >= end) return [[start, end]];
            const parts = [];
            if (from > start) parts.push([start, from]);
            if (to < end) parts.push([to, end]);
            return parts;
        });
    }
    return result;
}

const overlaps = (a, b) => a[0] < b[1] && a[1] > b[0];
const contains = (intervals, [start, end]) => intervals.some(([from, to]) => from <= start && to >= end);

module.exports = {DATE, zoneOf, weekday, addDays, hasHours, dayIntervals, merge, intersect, subtract, overlaps, contains};
