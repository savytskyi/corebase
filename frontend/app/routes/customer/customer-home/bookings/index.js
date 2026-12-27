import CustomerRoute from 'frontend/lib/customer-route';
import { hash } from 'rsvp';

export default class CustomerBookingsIndexRoute extends CustomerRoute {
  trackingName = 'customer.bookings/index model()';

  model() {
    return hash({
      user: this.user,
      business: this.business,
      customerId: this.session.isAuthenticated ? this.user.id : null,
    });
  }
}
