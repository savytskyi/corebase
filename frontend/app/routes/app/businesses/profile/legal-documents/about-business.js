import BusinessRoute from 'frontend/lib/business-route';

export default class AboutBusinessRoute extends BusinessRoute {
  trackingName = 'legal-documents/about-business model()';
  requiredRole = 'isOwnerOrAbove';
}
