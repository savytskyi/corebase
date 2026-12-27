import PageRoute from 'frontend/lib/page-route';

export default class SignupCodeRoute extends PageRoute {
  trackingName = 'signup/code afterModel()';

  afterModel() {
    this.trackVisit();
  }
}
