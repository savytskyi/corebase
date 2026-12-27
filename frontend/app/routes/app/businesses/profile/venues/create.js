import BusinessRoute from 'frontend/lib/business-route';
import { hash } from 'rsvp';

export default class VenuesCreateRoute extends BusinessRoute {
  trackingName = 'venues/create model()';

  model() {
    return hash({
      venue: this.store.createRecord('venue', { businessId: this.businessId }),
      business: this.business,
    });
  }
}
