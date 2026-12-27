import Component from '@glimmer/component';
import { action } from '@ember/object';
import { service } from '@ember/service';
import { tracked } from '@glimmer/tracking';
import PagedList from 'frontend/lib/paged-list';
import { bookingQuery } from 'frontend/utils/booking-query';

// The bookings of @customerId at @business; none for somebody who is not signed in.
export default class CustomerBookingListComponent extends Component {
  @service store;

  @tracked date = null;
  @tracked list = null;

  constructor(owner, args) {
    super(owner, args);
    this.open();
  }

  get query() {
    const { business, customerId } = this.args;
    return bookingQuery(
      { business_id: business.id, customer_id: customerId },
      { date: this.date },
    );
  }

  @action
  open() {
    this.list = this.args.customerId
      ? new PagedList(this.store, 'booking', this.query)
      : null;
    this.list?.show(1);
  }

  get bookings() {
    return this.list?.records?.slice() ?? [];
  }

  @action
  setDate(date) {
    this.date = date;
    this.list?.change(this.query);
  }
}
