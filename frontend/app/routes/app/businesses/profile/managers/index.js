import BusinessRoute from 'frontend/lib/business-route';
import { hash } from 'rsvp';

export default class ManagersIndexRoute extends BusinessRoute {
  trackingName = 'managers/index model()';
  currentPage = 'Managers';
  requiredRole = 'isAdminOrAbove';

  model() {
    return hash({
      user: this.user,
      users: this.store.query('user', {
        business_id: this.businessId,
        is_manager: true,
      }),
      business: this.business,
    });
  }
}
