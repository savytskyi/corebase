import BusinessRoute from 'frontend/lib/business-route';

export default class VenuesProfileRoute extends BusinessRoute {
  trackingName = 'venues/profile model()';
  requiredRole = 'isManagerOrAbove';
}
