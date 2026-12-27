import moment from 'moment-timezone';
import { DATE_FORMAT } from 'frontend/utils/booking-slots';

const RELATIONS = [
  'customer',
  'venue',
  'transactions',
  'booking_items',
  'booking_items.employees',
  'booking_items.services',
];

// The request for a list of bookings. `scope` says whose they are; a filter is
// { payment, venue, service, employee, customer, date }, each of them optional. The
// date is a calendar day, which each venue has in its own time zone.
export function bookingQuery(
  scope,
  filter = {},
  sortKey = 'date',
  isReversed = true,
) {
  const query = {
    ...scope,
    ...(filter.payment && filter.payment !== 'All'
      ? { payment: filter.payment.toLowerCase() }
      : {}),
    // Flatpickr names a day by its midnight in the browser's time zone.
    date: filter.date && moment(filter.date).format(DATE_FORMAT),
    sort: sortKey,
    order: isReversed ? 'desc' : 'asc',
    include: RELATIONS,
  };
  for (const name of ['venue', 'service', 'employee', 'customer']) {
    if (filter[name]) {
      query[`${name}_id`] = filter[name].get('id');
    }
  }
  return Object.fromEntries(
    Object.entries(query).filter(([, value]) => value ?? false),
  );
}
