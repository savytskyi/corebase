import Component from '@glimmer/component';
import { action } from '@ember/object';

export default class EmployeeSelectionComponent extends Component {
  @action
  updateEmployee(employee) {
    // The API allows an employee per service; the form keeps to one for all.
    this.args.booking.bookingItems.forEach((item) => {
      item.employee = employee;
      item.employeeId = employee?.id ?? null;
    });
    this.args.onEmployeeUpdate(employee);
  }
}
