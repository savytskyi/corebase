import BusinessRoute from 'frontend/lib/business-route';

export default class VenuesBookingsRoute extends BusinessRoute {
  trackingName = 'venues/bookings model()';
  requiredRole = 'isManagerOrAbove';
}
