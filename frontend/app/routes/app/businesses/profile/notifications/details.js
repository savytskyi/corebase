import BusinessRoute from 'frontend/lib/business-route';
import { hash } from 'rsvp';

export default class NotificationsDetailsRoute extends BusinessRoute {
  trackingName = 'notifications/details model()';
  currentPage = 'Notifications';
  requiredRole = 'isManagerOrAbove';

  model() {
    let { notification_id } = this.paramsFor(
      'app.businesses.profile.notifications.details',
    );

    return hash({
      user: this.user,
      business: this.business,
      notification: this.store.findRecord('notification', notification_id),
    });
  }
}
