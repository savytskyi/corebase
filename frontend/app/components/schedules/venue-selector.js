import Component from '@glimmer/component';
import { action } from '@ember/object';

// @selected is the venue whose schedule is shown.
export default class ScheduleVenueSelectorComponent extends Component {
  @action
  updateVenue(venue) {
    const schedule = this.args.schedules.find(
      ({ venueId }) => Number(venueId) === Number(venue.id),
    );
    this.args.onSelect(schedule ?? null, venue);
  }
}
