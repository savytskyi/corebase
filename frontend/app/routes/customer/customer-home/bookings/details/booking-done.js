import CustomerRoute from 'frontend/lib/customer-route';

export default class CustomerBookingDoneRoute extends CustomerRoute {
  trackingName = 'customer/booking/done.js beforeModel()';

  requiresLogin = true;
}
