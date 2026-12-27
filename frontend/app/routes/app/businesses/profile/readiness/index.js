import BusinessRoute from 'frontend/lib/business-route';

export default class ReadinessRoute extends BusinessRoute {
  trackingName = 'readiness/index model()';
  currentPage = 'Business Readiness';
  requiredRole = 'isOwnerOrAbove';
}
