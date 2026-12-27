import BusinessRoute from 'frontend/lib/business-route';

export default class EmployeesProfileScheduleRoute extends BusinessRoute {
  trackingName = 'employees/schedule model()';
  requiredRole = 'isEmployeeOrAbove';
  redirectIfNoPermissions = 'app.businesses.profile.employees.index';
}
