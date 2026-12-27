import BusinessRoute from 'frontend/lib/business-route';

export default class AdminsProfileRoute extends BusinessRoute {
  trackingName = 'admins/profile model()';
  requiredRole = 'isOwnerOrAbove';
}
