import BusinessRoute from 'frontend/lib/business-route';
import { hash } from 'rsvp';

export default class ReviewsDetailsRoute extends BusinessRoute {
  currentPage = 'Manage Reviews';
  requiredRole = 'isEmployeeOrAbove';

  model() {
    let { review_id } = this.paramsFor(
      'app.businesses.profile.reviews.details',
    );

    return hash({
      user: this.user,
      business: this.business,
      venues: this.store.query('venue', { business_id: this.businessId }),
      services: this.store.query('service', { business_id: this.businessId }),
      review: this.store.findRecord('review', review_id),
      images: this.store.query('image', { review_id: review_id }),
    }).then(async (result) => {
      const { review, images } = result;
      review.images = images;
      // The response may come without these, or without their ids.
      if (review.bookingId) {
        const booking = await this.store.findRecord(
          'booking',
          review.bookingId,
        );
        review.booking = booking;
        // A review stays with its booking.
        result.bookings = [booking];
      }
      if (review.serviceId) {
        review.service = this.store.peekRecord('service', review.serviceId);
      }
      if (review.venueId) {
        review.venue = this.store.peekRecord('venue', review.venueId);
      }
      return result;
    });
  }
}
