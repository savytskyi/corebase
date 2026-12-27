import BusinessRoute from 'frontend/lib/business-route';

export default class MobileAppIndexRoute extends BusinessRoute {
  edits = 'business';
  trackingName = 'mobile-app/index model()';
  currentPage = 'Branding';
  requiredRole = 'isOwnerOrAbove';
}
