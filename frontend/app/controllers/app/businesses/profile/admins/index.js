import PeopleController from 'frontend/lib/people-controller';
import { service } from '@ember/service';

export default class AdminsIndexController extends PeopleController {
  @service currentBusiness;

  label = 'Admin';
  roleKey = 'isAdmin';

  get people() {
    return this.model.admins;
  }
}
