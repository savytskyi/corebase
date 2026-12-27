import Component from '@glimmer/component';
import { service } from '@ember/service';
import { action } from '@ember/object';
import { tracked } from '@glimmer/tracking';
import cancelBooking from 'frontend/utils/cancel-booking';

export default class ServicesCardComponent extends Component {
  @service router;

  @tracked isCancelling = false;

  @action
  async removeRecord() {
    this.isCancelling = true;
    if (await cancelBooking(this.args.booking)) {
      this.router.transitionTo(this.args.redirectTo);
    }
    this.isCancelling = false;
  }
}
