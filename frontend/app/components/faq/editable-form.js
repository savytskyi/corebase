import Component from '@glimmer/component';
import { action } from '@ember/object';
import { tracked } from '@glimmer/tracking';
import errorMessage from 'frontend/utils/error-message';
import { removeAfterConfirmation } from 'frontend/utils/records';

export default class FaqEditableFormComponent extends Component {
  @tracked editMode = false;

  @action
  async save() {
    try {
      await this.args.faq.save();
      this.editMode = false;
    } catch (error) {
      console.error(error);
      alert('Failed to save the FAQ. ' + errorMessage(error));
    }
  }

  @action
  toggleEdit() {
    this.editMode = !this.editMode;
  }

  @action
  removeRecord() {
    return removeAfterConfirmation(this.args.faq, 'FAQ');
  }
}
