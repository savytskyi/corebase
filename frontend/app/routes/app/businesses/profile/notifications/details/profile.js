import BusinessRoute from 'frontend/lib/business-route';

export default class NotificationsProfileRoute extends BusinessRoute {
  trackingName = 'notifications/details.profile model()';
  requiredRole = 'isManagerOrAbove';
}
