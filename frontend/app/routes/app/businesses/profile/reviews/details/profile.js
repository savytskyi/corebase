import BusinessRoute from 'frontend/lib/business-route';

export default class ReviewsProfileRoute extends BusinessRoute {
  trackingName = 'reviews/profile model()';
  requiredRole = 'isEmployeeOrAbove';
}
