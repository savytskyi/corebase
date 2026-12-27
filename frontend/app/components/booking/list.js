import { action } from '@ember/object';
import { service } from '@ember/service';
import { tracked } from '@glimmer/tracking';
import FilteredListComponent from 'frontend/lib/filtered-list-component';
import PagedList from 'frontend/lib/paged-list';
import { bookingQuery } from 'frontend/utils/booking-query';
import cancelBooking from 'frontend/utils/cancel-booking';
import { choices } from 'frontend/utils/list-records';
import { sortedByName } from 'frontend/utils/records';

// The bookings of @business, or those of @venueId, @employeeId or @customerId.
export default class BookingListComponent extends FilteredListComponent {
  @service store;

  availablePaymentTypes = ['All', 'Cash', 'Paid', 'Waiting'];

  // The latest bookings are on the first page.
  @tracked isReversed = true;
  @tracked list;
  @tracked venues = [];
  @tracked services = [];
  @tracked employees = [];
  @tracked customers = [];

  constructor(owner, args) {
    super(owner, args);
    this.open();
  }

  get query() {
    const { business, venueId, employeeId, customerId } = this.args;
    return bookingQuery(
      {
        business_id: business.id,
        venue_id: venueId,
        employee_id: employeeId,
        customer_id: customerId,
      },
      this.filter,
      this.sortKey,
      this.isReversed,
    );
  }

  // Also when the page changes to another venue or person.
  @action
  open() {
    this.filter = {};
    this.list = new PagedList(this.store, 'booking', this.query);
    this.list.show(1);
    this.loadChoices();
  }

  startsReversed(key) {
    return key === 'date';
  }

  changed() {
    this.list.change(this.query);
  }

  async loadChoices() {
    const { showVenues, showServices, showEmployees, showCustomers } =
      this.args;
    const all = (isShown, type, query) =>
      isShown ? this.queryOfBusiness(type, query) : [];
    try {
      const [venues, services, employees, customers] = await Promise.all([
        all(showVenues, 'venue'),
        all(showServices, 'service'),
        all(showEmployees, 'user', { is_employee: true }),
        all(showCustomers, 'user', { is_customer: true }),
      ]);
      this.venues = sortedByName(venues.slice(), 'displayName');
      this.services = sortedByName(services.slice(), 'displayName');
      this.employees = employees.slice();
      this.customers = customers.slice();
    } catch (error) {
      // The list itself is still of use.
      console.error(error);
    }
  }

  queryOfBusiness(type, query) {
    return this.store.query(type, {
      business_id: this.args.business.id,
      ...query,
    });
  }

  get bookings() {
    return this.list.records?.slice() ?? [];
  }

  // Even if there is nothing on the page.
  get isLoaded() {
    return this.list.records !== null;
  }

  get isEmpty() {
    return (
      this.isLoaded &&
      !this.list.isLoading &&
      this.list.total === 0 &&
      !Object.values(this.filter).some(Boolean)
    );
  }

  // Managers and people who left are no employees, but may have bookings.
  get availableEmployees() {
    const booked = this.bookings.flatMap((booking) =>
      booking.bookingItems.map((item) =>
        this.store.peekRecord('user', item.employeeId ?? ''),
      ),
    );
    return sortedByName(choices([...this.employees, ...booked]));
  }

  @action
  searchCustomers(search) {
    return this.queryOfBusiness('user', { is_customer: true, search });
  }

  @action
  removeRecord(booking) {
    return cancelBooking(booking);
  }
}
