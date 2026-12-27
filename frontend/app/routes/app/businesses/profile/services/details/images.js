import BusinessRoute from 'frontend/lib/business-route';

export default class ServicesImagesRoute extends BusinessRoute {
  trackingName = 'services/images model()';
  requiredRole = 'isManagerOrAbove';
}
