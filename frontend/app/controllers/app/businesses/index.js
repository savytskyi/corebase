import Controller from '@ember/controller';
import { sortedByName } from 'frontend/utils/records';

export default class BusinessesIndexController extends Controller {
  get sortedObjects() {
    const saved = this.model.businesses?.filter((business) => !business.isNew);
    return sortedByName(saved, 'displayName');
  }
}
