import BusinessRoute from 'frontend/lib/business-route';
import { hash } from 'rsvp';

export default class NotificationsIndexRoute extends BusinessRoute {
  trackingName = 'notifications/index model()';
  currentPage = 'Notifications';
  requiredRole = 'isManagerOrAbove';

  model() {
    return hash({
      user: this.user,
      business: this.business,

      notifications: this.store.query('notification', {
        business_id: this.businessId,
        created: true,
      }),
    });
  }
}
