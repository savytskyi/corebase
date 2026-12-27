import BusinessRoute from 'frontend/lib/business-route';
import { hash } from 'rsvp';

export default class AdminsIndexRoute extends BusinessRoute {
  trackingName = 'admins/index model()';
  currentPage = 'Manage Admins';
  requiredRole = 'isOwnerOrAbove';

  model() {
    return hash({
      admins: this.store.query('user', {
        business_id: this.businessId,
        is_admin: true,
      }),
      user: this.user,
      business: this.business,
    });
  }
}
