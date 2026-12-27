import PeopleController from 'frontend/lib/people-controller';

export default class ManagersIndexController extends PeopleController {
  label = 'Manager';
  roleKey = 'isManager';
}
