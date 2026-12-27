import BusinessRoute from 'frontend/lib/business-route';

export default class ManagersProfileRoute extends BusinessRoute {
  trackingName = 'managers/profile model()';
  requiredRole = 'isAdminOrAbove';
}
