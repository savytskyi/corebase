import BusinessRoute from 'frontend/lib/business-route';

export default class ServicesProfileUpdateRoute extends BusinessRoute {
  edits = 'service';
  trackingName = 'services/update model()';
  requiredRole = 'isManagerOrAbove';
}
