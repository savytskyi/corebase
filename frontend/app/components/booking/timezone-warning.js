import Component from '@glimmer/component';

import moment from 'moment-timezone';

export default class TimezoneWarningComponent extends Component {
  get sameTimezone() {
    return moment.tz.guess() === this.selectedTimezone;
  }

  get timezoneName() {
    return moment.tz.guess();
  }

  get selectedTimezone() {
    let selectedVenue = this.args.venue;
    if (selectedVenue === null || selectedVenue === undefined) {
      return 'UTC';
    } else {
      let timezoneName = selectedVenue.get('timezoneName');
      if (timezoneName === null || timezoneName === undefined) {
        return 'UTC';
      } else {
        return timezoneName;
      }
    }
  }
}
