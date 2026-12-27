import Controller from '@ember/controller';
import { service } from '@ember/service';
import { action } from '@ember/object';
import { tracked } from '@glimmer/tracking';

export default class VenuesViewScheduleController extends Controller {
  @service currentBusiness;

  @tracked isEditable = false;

  reset() {
    this.isEditable = false;
  }

  @action
  toggleEditMode() {
    this.isEditable = !this.isEditable;
  }

  @action
  stopEditing(venue) {
    // Saving takes a while: by now another venue may be shown.
    if (!venue || venue === this.model.venue) {
      this.isEditable = false;
    }
  }
}
