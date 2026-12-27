import Controller from '@ember/controller';
import { service } from '@ember/service';
import { action } from '@ember/object';

export default class TransactionsProfileController extends Controller {
  @service router;

  @action
  openBooking() {
    this.router.transitionTo(
      'app.businesses.profile.bookings.details.profile',
      this.model.transaction.bookingId,
    );
  }

  @action
  openUser() {
    this.router.transitionTo(
      'app.businesses.profile.users.details.profile',
      this.model.transaction.userId,
    );
  }
}
