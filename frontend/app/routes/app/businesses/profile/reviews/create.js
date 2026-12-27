import BusinessRoute from 'frontend/lib/business-route';
import queryAll from 'frontend/utils/query-all';
import { hash } from 'rsvp';

export default class ReviewsCreateRoute extends BusinessRoute {
  trackingName = 'reviews/create model()';

  model() {
    return hash({
      review: this.store.createRecord('review', {
        businessId: this.businessId,
      }),
      // Appointments that are over and have no review yet.
      bookings: queryAll(this.store, 'booking', {
        business_id: this.businessId,
        reviewable: true,
        include: [
          'customer',
          'venue',
          'booking_items',
          'booking_items.employee',
          'booking_items.service',
        ],
      }),
      venues: this.store.query('venue', { business_id: this.businessId }),
      services: this.store.query('service', { business_id: this.businessId }),
    });
  }
}
