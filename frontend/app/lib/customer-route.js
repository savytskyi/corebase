import PageRoute from 'frontend/lib/page-route';

const HOME = 'customer.customer-home';

// A page of the public booking site, below customer.customer-home.
export default class CustomerRoute extends PageRoute {
  requiresLogin = false;

  get business() {
    return this.modelFor(HOME).business;
  }

  get user() {
    return this.modelFor(HOME).user;
  }

  beforeModel() {
    if (this.requiresLogin && !this.session.isAuthenticated) {
      return this.router.transitionTo('customer.customer-login');
    }
    this.trackVisit();
  }
}
