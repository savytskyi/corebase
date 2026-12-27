import BusinessRoute from 'frontend/lib/business-route';
import { hash } from 'rsvp';

export default class ServicesCreateRoute extends BusinessRoute {
  trackingName = 'services/create model()';
  requiredRole = 'isManagerOrAbove';

  model() {
    return hash({
      service: this.store.createRecord('service', {
        businessId: this.businessId,
      }),
      business: this.store.findRecord('business', this.businessId, {
        include: ['managers', 'employees'],
      }),
    });
  }
}
