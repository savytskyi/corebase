import { initAnalytics } from 'frontend/utils/analytics';
import PageRoute from 'frontend/lib/page-route';

export default class SignupRoute extends PageRoute {
  trackingName = 'signup beforeModel()';

  beforeModel() {
    initAnalytics();
    this.trackVisit();
    this.session.prohibitAuthentication(() =>
      this.router.transitionTo('app.index', 'v1'),
    );
  }
}
