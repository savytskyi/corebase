import CustomerRoute from 'frontend/lib/customer-route';
import { hash } from 'rsvp';

export default class CustomerVenuesProfileRoute extends CustomerRoute {
  trackingName = 'customer.venues/index model()';

  model() {
    return hash({
      user: this.user,
      business: this.business,
      venues: this.store.query('venue', {
        business_id: this.business.id,
        include: ['venues', 'employees'],
      }),
    });
  }
}
