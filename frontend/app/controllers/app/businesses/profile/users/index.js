import PeopleController from 'frontend/lib/people-controller';

export default class UsersIndexController extends PeopleController {
  label = 'user';

  // One page, by name, as the server sorts them.
  get sortedObjects() {
    return this.model.users.records.slice();
  }
}
