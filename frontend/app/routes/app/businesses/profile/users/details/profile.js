import BusinessRoute from 'frontend/lib/business-route';

export default class UsersProfileRoute extends BusinessRoute {
  trackingName = 'users/profile model()';
  requiredRole = 'isEmployeeOrAbove';
}
