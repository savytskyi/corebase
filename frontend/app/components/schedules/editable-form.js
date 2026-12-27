import Component from '@glimmer/component';
import { action } from '@ember/object';
import { tracked } from '@glimmer/tracking';
import errorMessage from 'frontend/utils/error-message';
import { discardChanges } from 'frontend/utils/records';
import { DAYS } from 'frontend/utils/schedule';

export default class SchedulesEditableFormComponent extends Component {
  days = DAYS;

  @tracked errorMessage;

  @action
  async onDone() {
    const { objectWithSchedule } = this.args;
    const validationError =
      objectWithSchedule.validateAndReturnErrorIfAny(true);
    if (validationError !== null) {
      alert(validationError);
      return;
    }
    this.errorMessage = null;
    try {
      await objectWithSchedule.save();
      this.args.onDone?.(objectWithSchedule);
    } catch (error) {
      console.error(error);
      if (this.isDestroying) {
        // Nobody can correct it any more.
        discardChanges(objectWithSchedule);
      } else {
        this.errorMessage = errorMessage(
          error,
          'Could not save the schedule. Please try again.',
        );
      }
    }
  }

  @action
  onCancel() {
    const { objectWithSchedule } = this.args;
    if (objectWithSchedule.isNew) {
      objectWithSchedule.destroyRecord();
    } else {
      objectWithSchedule.rollbackAttributes();
    }
    this.args.onCancel();
  }
}
