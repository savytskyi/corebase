import BusinessRoute from 'frontend/lib/business-route';

export default class ServicesReviewsRoute extends BusinessRoute {
  trackingName = 'services/reviews model()';
  requiredRole = 'isManagerOrAbove';
}
