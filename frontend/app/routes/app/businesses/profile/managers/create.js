import BusinessRoute from 'frontend/lib/business-route';
import { hash } from 'rsvp';

export default class ManagersCreateRoute extends BusinessRoute {
  trackingName = 'managers/create model()';
  requiredRole = 'isAdminOrAbove';

  model() {
    return hash({
      user: this.store.createRecord('user', { isManager: true }),
      business: this.business,
    });
  }
}
