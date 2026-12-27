import Component from '@glimmer/component';
import { action } from '@ember/object';

export default class VenueSelectionComponent extends Component {
  @action
  updateVenue(venue) {
    const { booking } = this.args;
    booking.venue = venue;
    booking.venueId = venue?.id ?? null;
    // Services and free times are those of a venue.
    booking.startAt = null;
    booking.bookingItems = [];
    this.args.onVenueUpdate(venue);
  }
}
