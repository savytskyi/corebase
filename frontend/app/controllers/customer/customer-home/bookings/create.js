import Controller from '@ember/controller';
import { service } from '@ember/service';
import { action } from '@ember/object';

export default class CustomerBookingCreateController extends Controller {
  @service session;

  @action
  logout() {
    return this.session.logout();
  }
}
