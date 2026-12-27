import BusinessRoute from 'frontend/lib/business-route';
import queryAll from 'frontend/utils/query-all';
import { hash } from 'rsvp';

export default class NotificationsIndexRoute extends BusinessRoute {
  trackingName = 'messaging/index model()';
  currentPage = 'Messages';
  requiredRole = 'isEmployeeOrAbove';

  model() {
    return hash({
      user: this.user,
      business: this.business,

      admins: this.store.query('user', {
        business_id: this.businessId,
        is_admin: true,
      }),

      managers: this.store.query('user', {
        business_id: this.businessId,
        is_manager: true,
      }),

      employees: this.store.query('user', {
        business_id: this.businessId,
        is_employee: true,
      }),

      customers: queryAll(this.store, 'user', {
        business_id: this.businessId,
        is_customer: true,
      }),

      messageRooms: this.store.query('messageRoom', {
        business_id: this.businessId,
        include: ['users'],
      }),
    });
  }
}
