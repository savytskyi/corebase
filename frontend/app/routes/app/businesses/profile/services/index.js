import BusinessRoute from 'frontend/lib/business-route';
import { hash } from 'rsvp';

export default class ServicesIndexRoute extends BusinessRoute {
  trackingName = 'services/index model()';
  currentPage = 'Manage Services';
  requiredRole = 'isManagerOrAbove';

  model() {
    return hash({
      user: this.user,
      services: this.store.query('service', { business_id: this.businessId }),
      business: this.business,
    });
  }
}
