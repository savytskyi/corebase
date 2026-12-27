import CustomerRoute from 'frontend/lib/customer-route';

export default class CustomerBookingErrorRoute extends CustomerRoute {
  trackingName = 'customer/booking/error.js beforeModel()';

  requiresLogin = true;
}
