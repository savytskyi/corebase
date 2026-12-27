import BusinessRoute from 'frontend/lib/business-route';
import { hash } from 'rsvp';

export default class UsersDetailsRoute extends BusinessRoute {
  currentPage = 'Customers';
  requiredRole = 'isEmployeeOrAbove';

  model() {
    let { user_id } = this.paramsFor('app.businesses.profile.users.details');

    return hash({
      me: this.user,
      business: this.business,
      user: this.store.findRecord('user', user_id),
      reviews: this.store.query('review', {
        customer_id: user_id,
        business_id: this.businessId,
      }),
      businessId: this.businessId,
    });
  }
}
