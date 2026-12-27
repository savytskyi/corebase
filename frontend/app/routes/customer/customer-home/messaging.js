import CustomerRoute from 'frontend/lib/customer-route';
import { hash } from 'rsvp';

export default class NotificationsIndexRoute extends CustomerRoute {
  trackingName = 'customer/messaging/index model()';
  requiresLogin = true;

  model() {
    return hash({
      user: this.user,
      business: this.business,

      admins: [],

      managers: this.store.query('user', {
        business_id: this.business.id,
        is_manager: true,
      }),

      employees: this.store.query('user', {
        business_id: this.business.id,
        is_employee: true,
      }),

      customers: [],

      messageRooms: [],
    });
  }
}
