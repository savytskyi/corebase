import moment from 'moment-timezone';
import { DATE_FORMAT, dateAtVenue } from 'frontend/utils/booking-slots';

// Filtering and sorting of lists that are loaded completely, such as reviews. A
// filter is { venue, service, employee, customer, date }, each of them optional.

const sameId = (id, record) =>
  !record || String(id) === String(record.get('id'));
const includesId = (ids, record) =>
  !record || ids.some((id) => sameId(id, record));

// Whether the review is of a booking on that calendar day, at its venue.
function isOfDay(review, date) {
  const startAt = review.get('booking.startAt');
  return (
    Boolean(startAt) &&
    dateAtVenue(startAt, review.get('venue.timezoneName')) ===
      moment(date).format(DATE_FORMAT)
  );
}

export function filterReviews(reviews, filter) {
  return (reviews?.slice() ?? []).filter(
    (review) =>
      sameId(review.venueId, filter.venue) &&
      sameId(review.customerId, filter.customer) &&
      includesId(
        review.loadedServices.map((service) => service.id),
        filter.service,
      ) &&
      includesId(
        review.employees.map((employee) => employee.id),
        filter.employee,
      ) &&
      (!filter.date || isOfDay(review, filter.date)),
  );
}

// Records without a value come first.
export function sortBy(records, valueOf, isReversed = false) {
  const sorted = records
    .map((record) => [valueOf(record), record])
    .sort(([a], [b]) => {
      const isMissing = [a ?? null, b ?? null].map((value) => value === null);
      if (isMissing[0] || isMissing[1]) {
        return isMissing[1] - isMissing[0];
      }
      return typeof a === 'string' ? a.localeCompare(b) : a - b;
    })
    .map(([, record]) => record);
  return isReversed ? sorted.reverse() : sorted;
}

// The distinct related records, to choose a filter from.
export function choices(records) {
  return [
    ...new Map(
      records
        .filter((record) => record?.get('id'))
        .map((record) => [record.get('id'), record]),
    ).values(),
  ];
}
