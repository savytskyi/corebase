import Controller from '@ember/controller';
import { service } from '@ember/service';

export default class MessagingController extends Controller {
  @service router;

  get chatScreenShown() {
    return (
      this.router.currentRouteName ===
      'app.businesses.profile.messaging.chat.index'
    );
  }
}
