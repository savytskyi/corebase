import { service } from '@ember/service';
import { action } from '@ember/object';
import FilteredListComponent from 'frontend/lib/filtered-list-component';
import { choices, filterReviews } from 'frontend/utils/list-records';
import { removeAfterConfirmation } from 'frontend/utils/records';

export default class ReviewsListComponent extends FilteredListComponent {
  @service currentBusiness;

  sortValues = {
    date: (review) => review.get('booking.startAt'),
    rating: (review) => review.rating,
    venue: (review) => review.get('venue.displayName'),
    customer: (review) => review.get('customer.fullName'),
    service: (review) => review.loadedServices.map((s) => s.displayName)[0],
    employee: (review) => review.employees.map((e) => e.fullName)[0],
  };

  get filtered() {
    return filterReviews(this.args.reviews, this.filter);
  }

  get reviews() {
    return this.args.reviews?.slice() ?? [];
  }

  get availableVenues() {
    return choices(this.reviews.map((review) => review.venue));
  }

  get availableCustomers() {
    return choices(this.reviews.map((review) => review.customer));
  }

  get availableServices() {
    return choices(this.reviews.flatMap((review) => review.loadedServices));
  }

  get availableEmployees() {
    return choices(this.reviews.flatMap((review) => review.employees.slice()));
  }

  @action
  removeRecord(review) {
    return removeAfterConfirmation(review, 'Review');
  }
}
