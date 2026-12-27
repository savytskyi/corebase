import Controller from '@ember/controller';
import { service } from '@ember/service';

export default class CustomerMessagingController extends Controller {
  @service router;

  get chatScreenShown() {
    return (
      this.router.currentRouteName ===
      'customer.customer-home.messaging.chat.index'
    );
  }
}
