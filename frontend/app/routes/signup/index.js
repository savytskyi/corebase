import PageRoute from 'frontend/lib/page-route';

export default class SignupIndexRoute extends PageRoute {
  trackingName = 'signup/index beforeModel()';

  beforeModel() {
    this.trackVisit();
  }
}
