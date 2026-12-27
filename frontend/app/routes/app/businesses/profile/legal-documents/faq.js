import BusinessRoute from 'frontend/lib/business-route';

export default class FaqIndexRoute extends BusinessRoute {
  trackingName = 'legal-documents/faq model()';
  requiredRole = 'isOwnerOrAbove';
}
