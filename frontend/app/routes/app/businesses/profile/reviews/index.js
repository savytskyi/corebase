import BusinessRoute from 'frontend/lib/business-route';
import { hash } from 'rsvp';

export default class ReviewsIndexRoute extends BusinessRoute {
  trackingName = 'reviews/index model()';
  currentPage = 'Manage Reviews';
  requiredRole = 'isEmployeeOrAbove';

  model() {
    return hash({
      user: this.user,
      reviews: this.store.query('review', { business_id: this.businessId }),
    });
  }
}
