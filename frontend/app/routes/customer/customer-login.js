import PageRoute from 'frontend/lib/page-route';

export default class CustomerLoginRoute extends PageRoute {
  trackingName = 'customer/login.js beforeModel()';

  beforeModel() {
    this.trackVisit();
    if (this.session.isAuthenticated) {
      this.router.transitionTo('customer.customer-home.bookings.create');
    }
  }

  async model() {
    const { businessUrlHandle } = this.modelFor('customer');
    const businesses = await this.store.query('business', {
      url_handle: businessUrlHandle,
    });
    return { businessUrlHandle, business: businesses.slice()[0] };
  }
}
