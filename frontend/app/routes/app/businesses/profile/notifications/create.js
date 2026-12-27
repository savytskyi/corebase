import BusinessRoute from 'frontend/lib/business-route';
import { hash } from 'rsvp';

export default class NotificationsCreateRoute extends BusinessRoute {
  trackingName = 'notifications/create model()';
  currentPage = 'Notifications';
  requiredRole = 'isManagerOrAbove';

  model() {
    return hash({
      user: this.user,
      business: this.business,
    });
  }
}
