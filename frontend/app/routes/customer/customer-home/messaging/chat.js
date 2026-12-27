import CustomerRoute from 'frontend/lib/customer-route';
import { hash } from 'rsvp';

export default class CustomerBookingDetailsRoute extends CustomerRoute {
  trackingName = 'customer/messaging/chat model()';
  requiresLogin = true;

  model() {
    let { room_id } = this.paramsFor('customer.customer-home.messaging.chat');

    return hash({
      user: this.user,
      business: this.business,
      messageRoom: this.store.findRecord('messageRoom', room_id),
    });
  }
}
