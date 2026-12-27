import BusinessRoute from 'frontend/lib/business-route';

export default class VenueScheduleRoute extends BusinessRoute {
  edits = 'venue';
  trackingName = 'venues/schedule model()';
  requiredRole = 'isManagerOrAbove';
}
