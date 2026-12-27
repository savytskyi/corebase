import BusinessRoute from 'frontend/lib/business-route';

export default class TermsOfServiceRoute extends BusinessRoute {
  trackingName = 'legal-documents/terms=of-service model()';
  requiredRole = 'isOwnerOrAbove';
}
