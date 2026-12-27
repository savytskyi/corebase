import Component from '@glimmer/component';
import { service } from '@ember/service';
import { action } from '@ember/object';
import { tracked } from '@glimmer/tracking';
import errorMessage from 'frontend/utils/error-message';

export default class VenueEditableFormComponent extends Component {
  @service router;

  @tracked errorMessage;
  @tracked isPhoneValid = true;

  @action
  onPhoneValidation(isValid) {
    this.isPhoneValid = isValid;
  }

  @action
  async onDone(event) {
    event.preventDefault();
    const { venue, transitionTo } = this.args;
    const validationError = venue.validateAndReturnErrorIfAny(
      this.isPhoneValid,
    );
    if (validationError !== null) {
      alert(validationError);
      return;
    }
    this.errorMessage = null;
    try {
      await venue.save();
      this.router.transitionTo(transitionTo);
    } catch (error) {
      console.error(error);
      this.errorMessage = errorMessage(
        error,
        'Could not save the venue. Please try again.',
      );
    }
  }

  @action
  onCancel() {
    const { venue, transitionToCancel } = this.args;
    if (venue.isNew) {
      venue.destroyRecord();
    } else {
      venue.rollbackAttributes();
    }
    this.router.transitionTo(transitionToCancel);
  }
}
