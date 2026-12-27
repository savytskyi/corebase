import BusinessRoute from 'frontend/lib/business-route';

export default class ServicesSettingsRoute extends BusinessRoute {
  trackingName = 'services/settings model()';
  requiredRole = 'isManagerOrAbove';
}
