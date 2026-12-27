import CustomerRoute from 'frontend/lib/customer-route';

export default class CustomerBookingProfileRoute extends CustomerRoute {
  trackingName = 'customer/bookings/details/profile.js beforeModel()';

  requiresLogin = true;
}
