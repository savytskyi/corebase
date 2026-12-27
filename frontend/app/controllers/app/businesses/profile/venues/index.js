import Controller from '@ember/controller';
import { service } from '@ember/service';
import { action } from '@ember/object';
import { removeAfterConfirmation, sortedByName } from 'frontend/utils/records';

export default class VenuesIndexController extends Controller {
  @service currentBusiness;

  get sortedObjects() {
    return sortedByName(this.model.venues, 'displayName');
  }

  @action
  removeRecord(venue) {
    return removeAfterConfirmation(venue, 'Venue');
  }
}
