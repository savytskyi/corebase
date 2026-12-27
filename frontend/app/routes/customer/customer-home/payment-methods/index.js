import CustomerRoute from 'frontend/lib/customer-route';
import { hash } from 'rsvp';

export default class CustomerPaymentDetailsIndexRoute extends CustomerRoute {
  trackingName = 'customer/payment-methods/index.js beforeModel()';
  requiresLogin = true;

  model() {
    return hash({
      business: this.business,
      user: this.user,
      paymentMethods: this.store.query('paymentMethod', {
        business_id: this.business.id,
      }),
    });
  }
}
