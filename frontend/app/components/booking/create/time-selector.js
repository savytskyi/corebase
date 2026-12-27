import Component from '@glimmer/component';
import moment from 'moment-timezone';

export default class TimeSelectorComponent extends Component {
  get selectedDateReadable() {
    const { date } = this.args;
    return date ? moment(date).format('MMM DD') : '';
  }
}
