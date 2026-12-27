import BusinessRoute from 'frontend/lib/business-route';
import { hash } from 'rsvp';

export default class EmployeesCreateRoute extends BusinessRoute {
  trackingName = 'employees/create model()';
  requiredRole = 'isManagerOrAbove';

  model() {
    return hash({
      user: this.store.createRecord('user', { isEmployee: true }),
      business: this.business,
      users: this.store.query('user', {
        business_id: this.businessId,
        is_employee: true,
      }),
    });
  }
}
