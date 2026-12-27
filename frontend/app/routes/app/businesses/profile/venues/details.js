import BusinessRoute from 'frontend/lib/business-route';
import { hash } from 'rsvp';

export default class VenuesDetailsRoute extends BusinessRoute {
  currentPage = 'Manage Venues';
  requiredRole = 'isManagerOrAbove';

  model() {
    let { venue_id } = this.paramsFor('app.businesses.profile.venues.details');

    return hash({
      user: this.user,
      venue: this.store.findRecord('venue', venue_id, {
        include: ['managers', 'employees', 'services'],
      }),
      business: this.store.findRecord('business', this.businessId, {
        include: ['managers', 'employees'],
      }),
      images: this.store.query('image', { venue_id: venue_id }),
      services: this.store.query('service', { business_id: this.businessId }),
    }).then((result) => {
      result.venue.images = result.images;
      return result;
    });
  }
}
