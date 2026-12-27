import BusinessRoute from 'frontend/lib/business-route';
import { hash } from 'rsvp';

export default class BusinessesUpdateRoute extends BusinessRoute {
  edits = 'business';
  model() {
    return hash({
      business: this.business,
      user: this.user,
    });
  }
}
