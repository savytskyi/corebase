import Component from '@glimmer/component';

import moment from 'moment';

export default class DurationsShowComponent extends Component {
  get duration() {
    let duration = this.args.duration;
    if (duration < 60) {
      return duration + 'min';
    } else {
      let momentDuration = moment.duration(this.args.duration, 'minutes');
      const minutes = momentDuration.get('minutes');
      let hours = momentDuration.get('hours') + 'h';
      if (minutes > 0) {
        hours += ' ' + minutes + 'm';
      }
      return hours;
    }
  }
}
