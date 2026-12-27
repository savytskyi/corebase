import BusinessRoute from 'frontend/lib/business-route';

export default class EmployeesBookingsRoute extends BusinessRoute {
  trackingName = 'employees/bookings model()';
  requiredRole = 'isEmployeeOrAbove';
  redirectIfNoPermissions = 'app.businesses.profile.employees.index';
}
