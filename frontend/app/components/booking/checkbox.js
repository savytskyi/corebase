import Component from '@glimmer/component';
import { service } from '@ember/service';
import { action } from '@ember/object';

export default class BookingCheckboxComponent extends Component {
  @service store;

  get bookedItems() {
    const id = Number(this.args.service.id);
    return this.args.booking.bookingItems.filter(
      (item) => Number(item.serviceId) === id,
    );
  }

  get isSelected() {
    return this.bookedItems.length > 0;
  }

  @action
  toggle() {
    const { booking, service } = this.args;
    const booked = this.bookedItems;
    if (booked.length > 0) {
      booking.bookingItems = booking.bookingItems.filter(
        (item) => !booked.includes(item),
      );
      booked.forEach((item) => item.unloadRecord());
    } else {
      // The inverse relationship adds the item to the booking.
      this.store.createRecord('bookingItem', {
        booking,
        service,
        serviceId: service.id,
        businessId: service.businessId,
        durationInMinutes: service.durationInMinutes,
      });
    }
    this.args.onChange(service);
  }
}
