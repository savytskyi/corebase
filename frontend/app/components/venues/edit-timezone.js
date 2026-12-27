import Component from '@glimmer/component';

import { action } from '@ember/object';
import moment from 'moment-timezone';

export default class VenueEditTimezoneComponent extends Component {
  get timezoneOptions() {
    let values = moment.tz
      .names()
      .reduce((memo, tz) => {
        let offset = moment.tz(tz).utcOffset();
        let displayOffset = offset ? moment.tz(tz).format('Z') : '';
        let displayName = `(GMT${displayOffset}) ${tz}`;
        memo.push({
          name: tz,
          offset: offset,
          displayName: displayName,
        });
        return memo;
      }, [])
      .sort((a, b) => {
        return a.offset - b.offset;
      });
    return values;
  }

  get venueTimezoneName() {
    let values = this.timezoneOptions;
    if (
      this.args.venue !== null &&
      this.args.venue !== undefined &&
      this.args.venue.timezoneName !== null &&
      this.args.venue.timezoneName !== undefined
    ) {
      let val = values.find((o) => o.name === this.args.venue.timezoneName);
      return val;
    } else {
      return null;
    }
  }

  @action
  updateTimezone(val) {
    this.args.venue.timezoneName = val.name;
    this.args.venue.timezoneOffset = val.offset;
  }
}
