import BusinessRoute from 'frontend/lib/business-route';

export default class WebWidgetIndex extends BusinessRoute {
  trackingName = 'web-widget/index model()';
  currentPage = 'Widget Settings';
  requiredRole = 'isAdminOrAbove';
}
