import Controller from '@ember/controller';
import { service } from '@ember/service';
import { action } from '@ember/object';

export default class CustomerLoginController extends Controller {
  @service router;

  @action
  onLogin() {
    this.router.transitionTo(
      'customer.customer-home.bookings.create',
      this.model.businessUrlHandle,
    );
  }
}
