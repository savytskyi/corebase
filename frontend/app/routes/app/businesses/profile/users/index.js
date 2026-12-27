import BusinessRoute from 'frontend/lib/business-route';
import PagedList from 'frontend/lib/paged-list';
import { hash } from 'rsvp';

export default class UsersIndexRoute extends BusinessRoute {
  trackingName = 'users/index model()';
  currentPage = 'Customers';
  requiredRole = 'isEmployeeOrAbove';

  model() {
    return hash({
      business: this.business,
      user: this.user,
      users: new PagedList(this.store, 'user', {
        business_id: this.businessId,
        is_customer: true,
      }).load(),
    });
  }
}
