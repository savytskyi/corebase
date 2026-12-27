import Component from '@glimmer/component';
import { service } from '@ember/service';
import { action } from '@ember/object';
import { tracked } from '@glimmer/tracking';
import errorMessage from 'frontend/utils/error-message';

export default class ReviewEditableFormComponent extends Component {
  @service router;

  @tracked errorMessage;

  get servicesForBooking() {
    const { review, services } = this.args;
    const items = review.booking?.get('bookingItems');
    if (!items) {
      return services;
    }
    const booked = items.map((item) => String(item.serviceId));
    return services.filter((service) => booked.includes(service.id));
  }

  get selectedService() {
    return this.args.review.loadedServices[0];
  }

  get bookingsForVenue() {
    const { review, bookings = [] } = this.args;
    if (!review.venueId) {
      return bookings;
    }
    return bookings.filter(
      (booking) => String(booking.venueId) === String(review.venueId),
    );
  }

  @action
  onRatingChange(rating) {
    this.args.review.rating = rating;
  }

  @action
  updateVenue(venue) {
    this.args.review.venue = venue;
    this.args.review.venueId = venue?.id ?? null;
  }

  @action
  updateService(service) {
    this.args.review.services = service ? [service] : [];
    this.args.review.serviceId = service?.id ?? null;
  }

  @action
  updateBooking(booking) {
    const { review, venues } = this.args;
    review.booking = booking;
    review.bookingId = booking?.id ?? null;
    review.customerId = booking?.customerId ?? null;
    review.employeeId =
      booking?.employeeId ??
      booking?.bookingItems.find((item) => item.employeeId)?.employeeId ??
      null;
    if (booking && !review.venueId) {
      this.updateVenue(
        venues.find((venue) => venue.id === String(booking.venueId)),
      );
    }
  }

  @action
  async onDone(event) {
    event.preventDefault();
    const { review, transitionTo } = this.args;
    const validationError = review.validateAndReturnErrorIfAny();
    if (validationError !== null) {
      alert(validationError);
      return;
    }
    this.errorMessage = null;
    try {
      await review.save();
      for (const image of review.images.slice()) {
        if (image.isNew) {
          image.reviewId = review.id;
          await image.save();
        }
      }
      this.router.transitionTo(transitionTo);
    } catch (error) {
      console.error(error);
      this.errorMessage = errorMessage(error);
      alert(
        'Failed to create a new object. Please check if all data is correct, and try again in a moment.',
      );
    }
  }

  @action
  onCancel() {
    const { review, transitionToCancel } = this.args;
    if (review.isNew) {
      review.destroyRecord();
    } else {
      review.rollbackAttributes();
    }
    this.router.transitionTo(transitionToCancel);
  }
}
