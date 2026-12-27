import BusinessRoute from 'frontend/lib/business-route';

export default class UsersBookingsRoute extends BusinessRoute {
  trackingName = 'users/bookings model()';
  requiredRole = 'isEmployeeOrAbove';
}
