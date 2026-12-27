import BusinessRoute from 'frontend/lib/business-route';

export default class BookingsProfileRoute extends BusinessRoute {
  trackingName = 'bookings/profile model()';
  requiredRole = 'isEmployeeOrAbove';
}
