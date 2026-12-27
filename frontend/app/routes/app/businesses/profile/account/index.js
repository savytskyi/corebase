import BusinessRoute from 'frontend/lib/business-route';
import { hash } from 'rsvp';

export default class AccountIndexRoute extends BusinessRoute {
  trackingName = 'app.businesses.profile.account.index model()';
  requiredRole = 'isEmployeeOrAbove';

  model() {
    return hash({
      business: this.store.findRecord('business', this.businessId),
      me: this.modelFor('app').user,
      user: this.modelFor('app').user,
    });
  }
}
