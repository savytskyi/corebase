import moment from 'moment-timezone';

// Turns the free time reported by GET /bookings/get/available into the days and
// start times a booking form can offer. The server decides what is free, and
// checks again when the booking is saved; nothing here is a rule of its own.
//
// `days` is that response: [{ date, venues: { [venueId]: { employee: { [id]:
// { availableTimes: [{ startAt, endAt }], services: [id] } } } } }].
// `request` is what the form asks for: { venueId, serviceIds, employeeIds, duration }.

const STEP = 15 * 60 * 1000;
export const DATE_FORMAT = 'YYYY-MM-DD';

export function nextHour(now = new Date()) {
  return { startAt: now, endAt: moment(now).add(1, 'hour').toDate() };
}

// The calendar day of an instant at the venue, as the server names it.
export function dateAtVenue(instant, timezoneName) {
  return moment(instant)
    .tz(timezoneName || 'UTC')
    .format(DATE_FORMAT);
}

// The employees who work at the venue and offer every selected service.
export function eligibleEmployees(employees, venueId, serviceIds) {
  if (!venueId || serviceIds.length === 0) {
    return [];
  }
  return employees.filter((employee) => {
    const offered = employee.services.map((service) => Number(service.id));
    return (
      employee.venues.some((venue) => Number(venue.id) === Number(venueId)) &&
      serviceIds.every((id) => offered.includes(Number(id)))
    );
  });
}

// [employeeId, [[start, end], ...]] of everyone who can take the booking that day.
function freeTimes(day, { venueId, serviceIds, employeeIds, duration }) {
  const atVenue = day?.venues[venueId]?.employee;
  if (!atVenue || duration <= 0 || !serviceIds.length) {
    return [];
  }
  return employeeIds
    .filter((id) =>
      serviceIds.every((service) =>
        atVenue[id]?.services?.includes(Number(service)),
      ),
    )
    .map((id) => [
      id,
      atVenue[id].availableTimes
        .map(({ startAt, endAt }) => [Date.parse(startAt), Date.parse(endAt)])
        .filter(([start, end]) => end - start >= duration * 60 * 1000),
    ])
    .filter(([, times]) => times.length > 0);
}

export function bookableDates(days, request, now = Date.now()) {
  return calendarAvailability(days, request, now).dates;
}

export function calendarAvailability(days, request, now = Date.now()) {
  const dates = [];
  let nextStart = null;
  for (const day of days) {
    const first = slotsForDay(day, request, now).next().value;
    if (first) {
      dates.push(day.date);
      const start = first.startAt.valueOf();
      nextStart = nextStart === null ? start : Math.min(nextStart, start);
    }
  }
  return { dates, nextStart };
}

// The start times on a date, each with the ids of the employees who are free.
export function slotsOn(days, date, request, now = Date.now()) {
  return [
    ...slotsForDay(
      days.find((day) => day.date === date),
      request,
      now,
    ),
  ];
}

// Changing the employee filter can move the grid while an offered time still fits.
export function slotIsAvailable(days, date, request, slot, employeeId) {
  const start = Number(slot.startAt);
  const end = Number(slot.endAt);
  const day = days.find((entry) => entry.date === date);
  return (
    end - start === request.duration * 60 * 1000 &&
    freeTimes(day, request).some(
      ([id, times]) =>
        id === employeeId &&
        times.some(([from, to]) => from <= start && end <= to),
    )
  );
}

function* slotsForDay(day, request, now) {
  const free = freeTimes(day, request);
  if (!free.length) return;
  const length = request.duration * 60 * 1000;
  const intervals = free.flatMap(([, times]) => times);
  const last = Math.max(...intervals.map(([, end]) => end)) - length;

  let start = Math.min(...intervals.map(([from]) => from));
  for (; start <= last; start += STEP) {
    if (start < now) continue;
    const end = start + length;
    const employeeIds = free
      .filter(([, times]) =>
        times.some(([from, to]) => from <= start && end <= to),
      )
      .map(([id]) => id);
    if (employeeIds.length > 0) {
      yield {
        startAt: moment(start),
        endAt: moment(end),
        duration: request.duration,
        employeeIds,
      };
    }
  }
}

// Staff may have booked a service for longer than it usually takes.
export function minutesOf(item) {
  return item.durationInMinutes || item.get('service.durationInMinutes');
}

// Gives the booking the slot's exact instants. Its services follow one another,
// all with the same employee.
export function assignSlot(booking, slot, employee) {
  booking.startAt = slot.startAt.toDate();
  booking.endAt = slot.endAt.toDate();
  let next = slot.startAt;
  booking.bookingItems.forEach((item) => {
    item.employee = employee;
    item.employeeId = employee.id;
    item.venueId = booking.venueId;
    item.startAt = next.toDate();
    next = next.clone().add(minutesOf(item), 'minutes');
    item.endAt = next.toDate();
  });
}
