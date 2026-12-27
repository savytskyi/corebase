import BusinessRoute from 'frontend/lib/business-route';
import { hash } from 'rsvp';

export default class ServicesDetailsRoute extends BusinessRoute {
  currentPage = 'Manage Services';
  requiredRole = 'isManagerOrAbove';

  model() {
    let { service_id } = this.paramsFor(
      'app.businesses.profile.services.details',
    );

    return hash({
      service: this.store.findRecord('service', service_id, {
        include: ['employees', 'venues'],
      }),
      business: this.store.findRecord('business', this.businessId, {
        include: ['managers', 'employees'],
      }),
      images: this.store.query('image', {
        service_id: service_id,
        business_id: this.businessId,
      }),
      venues: this.store.query('venue', { business_id: this.businessId }),
      reviews: this.store.query('review', {
        service_id: service_id,
        business_id: this.businessId,
      }),
    }).then((result) => {
      result.service.images = result.images;
      return result;
    });
  }
}
