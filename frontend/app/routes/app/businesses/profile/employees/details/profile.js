import BusinessRoute from 'frontend/lib/business-route';

export default class EmployeesProfileRoute extends BusinessRoute {
  trackingName = 'employees/profile model()';
  requiredRole = 'isEmployeeOrAbove';
  redirectIfNoPermissions = 'app.businesses.profile.employees.index';
}
