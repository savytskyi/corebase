import Route from '@ember/routing/route';
import { service } from '@ember/service';

export default class IndexRoute extends Route {
  @service session;
  @service router;

  beforeModel() {
    // The app route sends each kind of user on to their own start page.
    if (this.session.isAuthenticated) {
      this.router.transitionTo('app', 'v1');
    } else {
      this.router.transitionTo('login', 'v1');
    }
  }
}
