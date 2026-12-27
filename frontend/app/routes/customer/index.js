import PageRoute from 'frontend/lib/page-route';

export default class CustomerIndexRoute extends PageRoute {
  trackingName = 'customer/index.js beforeModel()';

  beforeModel() {
    this.trackVisit();
    if (this.session.isAuthenticated) {
      this.router.transitionTo('customer.customer-home.bookings.create');
    } else {
      this.router.transitionTo('customer.customer-login');
    }
  }
}
