import Route from '@ember/routing/route';
import { service } from '@ember/service';

// Kept for old links: a business is made in the registration.
export default class BusinessesCreateRoute extends Route {
  @service router;

  beforeModel() {
    this.router.replaceWith('app.registration.business-details');
  }
}
