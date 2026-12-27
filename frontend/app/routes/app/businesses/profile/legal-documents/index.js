import BusinessRoute from 'frontend/lib/business-route';

export default class LegalDocumentsIndexRoute extends BusinessRoute {
  trackingName = 'legal-documents/index model()';
  currentPage = 'Legal Documents';
  requiredRole = 'isOwnerOrAbove';
}
