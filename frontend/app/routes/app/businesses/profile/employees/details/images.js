import BusinessRoute from 'frontend/lib/business-route';

export default class EmployeesImagesRoute extends BusinessRoute {
  trackingName = 'employees/images model()';
  requiredRole = 'isEmployeeOrAbove';
  redirectIfNoPermissions = 'app.businesses.profile.employees.index';
}
