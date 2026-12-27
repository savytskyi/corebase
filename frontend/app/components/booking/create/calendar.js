import Component from '@glimmer/component';
import { action } from '@ember/object';
import moment from 'moment-timezone';
import { DATE_FORMAT, dateAtVenue } from 'frontend/utils/booking-slots';

// Offers @dates, which are calendar days at @venue; @date is the chosen one.
export default class BookingCalendarComponent extends Component {
  flatpickr = null;

  get today() {
    return dateAtVenue(new Date(), this.args.venue?.get('timezoneName'));
  }

  // Flatpickr keeps this function and asks it again on every redraw.
  enabledDates = [
    (day) => this.args.dates.includes(moment(day).format(DATE_FORMAT)),
  ];

  @action
  onReady(_selectedDates, _dateString, instance) {
    this.flatpickr = instance;
  }

  @action
  redraw() {
    this.flatpickr?.redraw();
  }

  @action
  onChange([day]) {
    // Flatpickr names a calendar day by its midnight in the browser's time zone.
    this.args.onSelect(moment(day).format(DATE_FORMAT));
  }
}
