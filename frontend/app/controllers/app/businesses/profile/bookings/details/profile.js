import Controller from '@ember/controller';
import { service } from '@ember/service';
import { action } from '@ember/object';

export default class BookingsProfileController extends Controller {
  @service router;

  @action
  openUser() {
    this.router.transitionTo(
      'app.businesses.profile.users.details.profile',
      this.model.booking.customerId,
    );
  }
}
