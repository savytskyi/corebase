import BusinessRoute from 'frontend/lib/business-route';
import { hash } from 'rsvp';

export default class VenuesIndexRoute extends BusinessRoute {
  trackingName = 'venues/index model()';
  currentPage = 'Manage Venues';
  requiredRole = 'isManagerOrAbove';

  model() {
    return hash({
      user: this.user,
      venues: this.store.query('venue', { business_id: this.businessId }),
    });
  }
}
