import { hash } from 'rsvp';
import { initAnalytics } from 'frontend/utils/analytics';
import { startPage } from 'frontend/utils/start-page';
import PageRoute from 'frontend/lib/page-route';

export default class AppRoute extends PageRoute {
  trackingName = 'routes/app afterModel()';

  beforeModel(transition) {
    const toLogin = () => this.router.transitionTo('login', 'v1');
    if (this.session.requireAuthentication(transition, toLogin)) {
      initAnalytics();
    }
  }

  async model() {
    const { users, businesses, venues } = await hash({
      users: this.store.query('user', { id: 'me' }),
      businesses: this.store.query('business', {
        include: ['venues', 'employees'],
      }),
      venues: this.store.findAll('venue'),
    });
    return { user: users.slice()[0], businesses, venues };
  }

  afterModel(model, transition) {
    this.trackVisit();
    if (!model.user) {
      return;
    }
    model.user.setAnalyticsData();
    const target = startPage(model, transition.targetName);
    if (target === 'logout') {
      this.session.invalidate();
    } else if (target) {
      this.router.transitionTo(...target);
    }
  }
}
