import BusinessRoute from 'frontend/lib/business-route';
import { hash } from 'rsvp';

export default class AdminsCreateRoute extends BusinessRoute {
  trackingName = 'admins/create model()';
  requiredRole = 'isOwnerOrAbove';

  model() {
    return hash({
      user: this.store.createRecord('user', {
        isAdmin: true,
      }),
      business: this.business,
    });
  }
}
