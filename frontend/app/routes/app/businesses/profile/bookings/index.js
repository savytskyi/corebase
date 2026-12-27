import BusinessRoute from 'frontend/lib/business-route';
import { hash } from 'rsvp';

export default class BookingsIndexRoute extends BusinessRoute {
  trackingName = 'bookings/index model()';
  currentPage = 'Manage Bookings';
  requiredRole = 'isEmployeeOrAbove';

  model() {
    return hash({
      user: this.user,
      business: this.business,
    });
  }
}
