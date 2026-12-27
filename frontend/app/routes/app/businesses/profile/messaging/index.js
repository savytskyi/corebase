import BusinessRoute from 'frontend/lib/business-route';

export default class NotificationsIndexRoute extends BusinessRoute {
  trackingName = 'messaging/index model()';
  currentPage = 'Messages';
  requiredRole = 'isEmployeeOrAbove';
}
