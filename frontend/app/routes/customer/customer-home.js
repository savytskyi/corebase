import { service } from '@ember/service';
import { hash } from 'rsvp';
import PageRoute from 'frontend/lib/page-route';

export default class CustomerHomeRoute extends PageRoute {
  @service currentBusiness;

  trackingName = 'customer/home.js beforeModel()';

  beforeModel() {
    this.trackVisit();
  }

  async model() {
    const { businessUrlHandle } = this.modelFor('customer');
    const { businesses, users } = await hash({
      businesses: this.store.query('business', {
        url_handle: businessUrlHandle,
      }),
      users: this.session.isAuthenticated
        ? this.store.query('user', { id: 'me' })
        : [],
    });
    return {
      businessUrlHandle,
      business: businesses.slice()[0],
      user: users.slice()[0],
      app_mode: 'v1',
    };
  }

  afterModel({ business, user }) {
    if (!business) {
      return this.router.replaceWith('404', 'no-such-business');
    }
    this.currentBusiness.enter(business.id);
    user?.setAnalyticsData();
  }

  deactivate() {
    this.currentBusiness.leave();
  }
}
