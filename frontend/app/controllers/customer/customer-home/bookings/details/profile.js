import Controller from '@ember/controller';
import { service } from '@ember/service';
import { action } from '@ember/object';
import { tracked } from '@glimmer/tracking';
import errorMessage from 'frontend/utils/error-message';

export default class CustomerBookingProfileController extends Controller {
  @tracked errorMessage;

  @service store;

  @tracked rating = 0;
  @tracked comment = '';
  @tracked reviewLoading = false;

  get paymentMethods() {
    var stream = [];
    this.model.paymentMethods.forEach(function (pm) {
      stream.push(pm);
    });
    return stream;
  }

  reset() {
    this.rating = 0;
    this.comment = '';
    this.errorMessage = null;
    this.reviewLoading = false;
  }

  @action
  async createReview() {
    const { model } = this;
    if (this.rating === 0) {
      this.errorMessage = 'Please select a rating';
      return;
    }
    if (this.comment === '') {
      this.errorMessage = 'Please enter a rating comment';
      return;
    }

    this.reviewLoading = true;
    let object = this.store.createRecord('review', {
      rating: this.rating,
      comments: this.comment,
      customer: this.model.user,
      booking: this.model.booking,
      bookingId: this.model.booking.id,
      businessId: this.model.business.id,
      customerId: this.model.user.id,
      venueId: this.model.booking.venueId,
      serviceId: this.model.booking.bookingItems[0].serviceId,
      employeeId: this.model.booking.bookingItems[0].employeeId,
    });

    try {
      await object.save();
    } catch (error) {
      model.booking.review = null;
      console.error(error);
      if (model === this.model) {
        this.errorMessage = errorMessage(error);
      }
      alert('Failed to create a review');
    } finally {
      this.reviewLoading = false;
    }
  }

  @action
  onRatingChange(val) {
    this.rating = val;
  }
}
