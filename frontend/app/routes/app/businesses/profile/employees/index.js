import BusinessRoute from 'frontend/lib/business-route';
import { hash } from 'rsvp';

export default class EmployeesIndexRoute extends BusinessRoute {
  trackingName = 'employees/index model()';
  currentPage = 'Manage Employees';
  requiredRole = 'isEmployeeOrAbove';

  model() {
    return hash({
      business: this.business,
      user: this.user,
      users: this.store.query('user', {
        business_id: this.businessId,
        is_employee: true,
      }),
    });
  }
}
