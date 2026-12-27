import Component from '@glimmer/component';
import { service } from '@ember/service';
import { action } from '@ember/object';
import { tracked } from '@glimmer/tracking';
import errorMessage from 'frontend/utils/error-message';

export default class ServiceEditableFormComponent extends Component {
  @service router;

  @tracked errorMessage;

  priceInDollars = ((this.args.service?.priceInCents ?? 0) / 100).toFixed(2);

  @action
  onPriceUpdate(event) {
    // Rounded, because 19.99 * 100 is 1998.9999999999998.
    const cents = Math.round(Number(event.target.value) * 100);
    if (Number.isInteger(cents) && cents >= 0) {
      this.args.service.priceInCents = cents;
    } else {
      alert('Incorrect price value');
    }
  }

  @action
  async onDone(event) {
    event.preventDefault();
    const { service, transitionTo } = this.args;
    const validationError = service.validateAndReturnErrorIfAny();
    if (validationError !== null) {
      alert(validationError);
      return;
    }
    this.errorMessage = null;
    try {
      await service.save();
      this.router.transitionTo(transitionTo);
    } catch (error) {
      console.error(error);
      this.errorMessage = errorMessage(error);
      alert(
        'Failed to create a new object. Please check if all data is correct, and try again in a moment.',
      );
    }
  }

  @action
  onCancel() {
    const { service, transitionToCancel } = this.args;
    if (service.isNew) {
      service.destroyRecord();
    } else {
      service.rollbackAttributes();
    }
    this.router.transitionTo(transitionToCancel);
  }
}
