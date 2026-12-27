import Component from '@glimmer/component';
import { service } from '@ember/service';
import { minutesOf } from 'frontend/utils/booking-slots';

export default class ServiceSelectorComponent extends Component {
  @service store;

  get availableServices() {
    const venueId = Number(this.args.booking.venueId);
    const offered = (this.args.services ?? []).filter((service) =>
      service.venues.some((venue) => Number(venue.id) === venueId),
    );
    // A booking may still have a service that is not offered any more.
    const others = this.args.booking.bookingItems
      .map((item) => this.store.peekRecord('service', String(item.serviceId)))
      .filter((service) => service && !offered.includes(service));
    return [...offered, ...new Set(others)];
  }

  get totalServicesDuration() {
    return this.args.booking.bookingItems.reduce(
      (total, item) => total + minutesOf(item),
      0,
    );
  }
}
