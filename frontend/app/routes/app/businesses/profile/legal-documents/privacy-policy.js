import BusinessRoute from 'frontend/lib/business-route';

export default class PrivacyPolicyRoute extends BusinessRoute {
  trackingName = 'legal-documents/privacy-policy model()';
  requiredRole = 'isOwnerOrAbove';
}
