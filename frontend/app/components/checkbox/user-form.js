import Component from '@glimmer/component';
import { action } from '@ember/object';
import { tracked } from '@glimmer/tracking';
import errorMessage from 'frontend/utils/error-message';

// Adds @obj to, or removes it from, the list @arrayKey of @objectToSave.
export default class UserForm extends Component {
  @tracked errorMessage;
  @tracked isLoading = false;

  get isSelected() {
    return this.args.array.some((entry) => entry.id === this.args.obj.id);
  }

  @action
  async updateSelection() {
    const { obj, objectToSave, arrayKey } = this.args;
    const before = objectToSave[arrayKey].slice();
    objectToSave[arrayKey] = this.isSelected
      ? before.filter((entry) => entry.id !== obj.id)
      : [...before, obj];
    this.errorMessage = null;
    this.isLoading = true;
    try {
      await objectToSave.save();
    } catch (error) {
      console.error(error);
      objectToSave[arrayKey] = before;
      this.errorMessage = errorMessage(error);
    } finally {
      this.isLoading = false;
    }
  }
}
