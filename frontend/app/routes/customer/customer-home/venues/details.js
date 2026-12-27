import CustomerRoute from 'frontend/lib/customer-route';
import { hash } from 'rsvp';

export default class CustomerVenuesProfileRoute extends CustomerRoute {
  trackingName = 'customer/venues/details.js beforeModel()';

  model() {
    let { venue_id } = this.paramsFor('customer.customer-home.venues.details');

    return hash({
      business: this.business,
      user: this.user,

      venue: this.store.findRecord('venue', venue_id, {
        include: ['employees'],
      }),

      services: this.store.query('service', {
        business_id: this.business.id,
        venue_id: venue_id,
        include: ['venues', 'employees'],
      }),

      employees: this.store.query('user', {
        business_id: this.business.id,
        venue_id: venue_id,
        is_employee: true,
        include: ['venues', 'services'],
      }),
    });
  }
}
