import BusinessRoute from 'frontend/lib/business-route';

export default class VenuesImagesRoute extends BusinessRoute {
  trackingName = 'venues/images model()';
  requiredRole = 'isManagerOrAbove';
}
