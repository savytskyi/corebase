import CustomerRoute from 'frontend/lib/customer-route';
import { hash } from 'rsvp';

export default class CustomerBookingDetailsRoute extends CustomerRoute {
  trackingName = 'customer/booking/details.js beforeModel()';
  requiresLogin = true;

  model() {
    let { booking_id } = this.paramsFor(
      'customer.customer-home.bookings.details',
    );

    return hash({
      business: this.business,
      user: this.user,

      paymentMethods: this.store.query('paymentMethod', {
        business_id: this.business.id,
      }),
      booking: this.store.findRecord('booking', booking_id, {
        include: [
          'customer',
          'venue',
          'booking_items',
          'transaction',
          'booking_items.employee',
          'booking_items.service',
        ],
      }),
    });
  }
}
