import BusinessRoute from 'frontend/lib/business-route';
import { hash } from 'rsvp';

export default class EmployeesDetailsRoute extends BusinessRoute {
  currentPage = 'Manage Employees';
  requiredRole = 'isEmployeeOrAbove';

  model() {
    let { employee_id } = this.paramsFor(
      'app.businesses.profile.employees.details',
    );

    return hash({
      me: this.user,
      business: this.business,
      user: this.store.findRecord('user', employee_id, {
        include: ['venues', 'services'],
      }),
      images: this.store.query('image', {
        user_id: employee_id,
        business_id: this.businessId,
      }),
      schedules: this.store.query('employee_schedule', {
        employee_id: employee_id,
        business_id: this.businessId,
      }),
      services: this.store.query('service', {
        business_id: this.businessId,
      }),
      venues: this.store.query('venue', {
        business_id: this.businessId,
      }),
      reviews: this.store.query('review', {
        employee_id: employee_id,
        business_id: this.businessId,
      }),
      businessId: this.businessId,
    }).then((result) => {
      result.user.tempBusinessId = this.businessId;
      result.user.images = result.images;
      return result;
    });
  }
}
