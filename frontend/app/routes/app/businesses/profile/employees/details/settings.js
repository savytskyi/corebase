import BusinessRoute from 'frontend/lib/business-route';

export default class EmployeesSettingsRoute extends BusinessRoute {
  trackingName = 'employees/settings model()';
  requiredRole = 'isManagerOrAbove';
  redirectIfNoPermissions = 'app.businesses.profile.employees.index';
}
