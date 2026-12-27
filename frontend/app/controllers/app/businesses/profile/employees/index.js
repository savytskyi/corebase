import PeopleController from 'frontend/lib/people-controller';

export default class EmployeesIndexController extends PeopleController {
  label = 'Employee';
  roleKey = 'isEmployee';
}
