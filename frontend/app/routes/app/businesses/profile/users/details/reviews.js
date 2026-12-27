import BusinessRoute from 'frontend/lib/business-route';

export default class UsersReviewsRoute extends BusinessRoute {
  trackingName = 'users/reviews model()';
  requiredRole = 'isEmployeeOrAbove';
}
