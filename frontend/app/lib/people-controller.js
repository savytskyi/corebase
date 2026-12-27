import Controller from '@ember/controller';
import { action } from '@ember/object';
import { removeAfterConfirmation, sortedByName } from 'frontend/utils/records';

// The lists of admins, managers, employees and customers of a business.
export default class PeopleController extends Controller {
  label = 'User';
  roleKey = null;

  get people() {
    return this.model.users;
  }

  get sortedObjects() {
    return sortedByName(this.people?.filter((user) => user[this.roleKey]));
  }

  @action
  removeRecord(person) {
    if (Number(this.model.business.userId) === Number(person.id)) {
      alert("You can't remove business owner");
    } else if (Number(this.model.user.id) === Number(person.id)) {
      alert("You can't remove your user account");
    } else {
      return removeAfterConfirmation(person, this.label);
    }
  }
}
