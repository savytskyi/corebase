import CustomerRoute from 'frontend/lib/customer-route';
import { hash } from 'rsvp';

export default class CustomerServicesDetailsRoute extends CustomerRoute {
  trackingName = 'customer/services/details.js beforeModel()';

  model() {
    let { service_id } = this.paramsFor(
      'customer.customer-home.services.details',
    );

    return hash({
      business: this.business,
      user: this.user,

      service: this.store.findRecord('service', service_id, {
        include: ['employees', 'images'],
      }),
      images: this.store.query('image', {
        service_id: service_id,
        business_id: this.business.id,
      }),
      reviews: this.store.query('review', {
        service_id: service_id,
        business_id: this.business.id,
      }),
    });
  }
}
