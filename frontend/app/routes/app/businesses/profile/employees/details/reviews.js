import BusinessRoute from 'frontend/lib/business-route';

export default class EmployeesReviewsRoute extends BusinessRoute {
  trackingName = 'employees/reviews model()';
  requiredRole = 'isEmployeeOrAbove';
  redirectIfNoPermissions = 'app.businesses.profile.employees.index';
}
