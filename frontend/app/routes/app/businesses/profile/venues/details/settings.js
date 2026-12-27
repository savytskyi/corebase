import BusinessRoute from 'frontend/lib/business-route';

export default class VenuesSettingsRoute extends BusinessRoute {
  trackingName = 'venues/settings model()';
  requiredRole = 'isManagerOrAbove';
}
