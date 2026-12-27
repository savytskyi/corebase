import Component from '@glimmer/component';

import moment from 'moment-timezone';

export default class FullDateComponent extends Component {
  get sameTimezone() {
    let localTimezone = moment.tz.guess();
    let selected = this.selectedTimezone;
    // Offsets at the shown moment, not today's: daylight saving may differ.
    const shown = this.args.date || this.args.startAt;
    let localOffset = moment(shown).tz(localTimezone).utcOffset();
    let selectedOffset = moment(shown).tz(selected).utcOffset();
    return localOffset === selectedOffset;
  }

  get timezoneName() {
    return moment.tz.guess();
  }

  get dateFormat() {
    return this.args.dateFormat ?? 'ddd, MMM DD, HH:mm';
  }

  get dateAtVenueTimezone() {
    return moment(this.args.date)
      .tz(this.selectedTimezone)
      .format(this.dateFormat);
  }

  get dateAtLocalTimezone() {
    return moment(this.args.date).format(this.dateFormat);
  }

  get startAtVenueTimezone() {
    return moment(this.args.startAt)
      .tz(this.selectedTimezone)
      .format(this.args.startAtFormat);
  }

  get endAtVenueTimezone() {
    return moment(this.args.endAt)
      .tz(this.selectedTimezone)
      .format(this.args.endAtFormat);
  }

  get startAtLocalTimezone() {
    return moment(this.args.startAt).format(this.args.startAtFormat);
  }

  get endAtLocalTimezone() {
    return moment(this.args.endAt).format(this.args.endAtFormat);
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
