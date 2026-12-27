import Controller from '@ember/controller';
import { service } from '@ember/service';
import { action } from '@ember/object';
import { removeAfterConfirmation, sortedByName } from 'frontend/utils/records';

export default class ServicesIndexController extends Controller {
  @service currentBusiness;

  get sortedObjects() {
    return sortedByName(this.model.services, 'displayName');
  }

  @action
  removeRecord(service) {
    return removeAfterConfirmation(service, 'Service');
  }
}
