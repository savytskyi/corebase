import Component from '@glimmer/component';
import moment from 'moment-timezone';

export default class TimeframePerEmployeeComponent extends Component {
  get isSelected() {
    const { selectedTime, selectedEmployee, employee, timeframe } = this.args;
    return Boolean(
      selectedTime &&
        selectedEmployee &&
        moment(selectedTime).isSame(timeframe.startAt) &&
        employee.id === selectedEmployee.id,
    );
  }
}
