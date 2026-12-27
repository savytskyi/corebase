import { hash } from 'rsvp';
import PageRoute from 'frontend/lib/page-route';

export default class BusinessesIndexRoute extends PageRoute {
  trackingName = 'businesses/index model()';

  model() {
    this.trackVisit();
    return hash({ businesses: this.store.findAll('business') });
  }
}
