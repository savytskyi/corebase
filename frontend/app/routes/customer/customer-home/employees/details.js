import CustomerRoute from 'frontend/lib/customer-route';
import { hash } from 'rsvp';

export default class CustomerEmployeesDetailsRoute extends CustomerRoute {
  trackingName = 'customer/employees/details.js beforeModel()';

  model() {
    let { employee_id } = this.paramsFor(
      'customer.customer-home.employees.details',
    );

    return hash({
      business: this.business,
      user: this.user,

      employee: this.store.findRecord('user', employee_id, {
        include: ['services'],
      }),
      images: this.store.query('image', {
        user_id: employee_id,
        business_id: this.business.id,
      }),
      reviews: this.store.query('review', {
        employee_id: employee_id,
        business_id: this.business.id,
      }),
    });
  }
}
