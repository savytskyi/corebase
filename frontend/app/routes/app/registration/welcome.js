import PageRoute from 'frontend/lib/page-route';

export default class RegistrationWelcomeRoute extends PageRoute {
  trackingName = 'registration/welcome afterModel()';

  afterModel() {
    this.trackVisit();
  }
}
