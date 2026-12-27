import BusinessRoute from 'frontend/lib/business-route';

export default class ServicesProfileRoute extends BusinessRoute {
  trackingName = 'services/profile model()';
  requiredRole = 'isManagerOrAbove';
}
