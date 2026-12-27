import Controller from '@ember/controller';

// The selects of the form need arrays, not live record collections.
export default class ReviewsCreateController extends Controller {
  get services() {
    return this.model.services?.slice() ?? [];
  }

  get bookings() {
    return this.model.bookings?.slice() ?? [];
  }

  get venues() {
    return this.model.venues?.slice() ?? [];
  }
}
