import PageRoute from 'frontend/lib/page-route';

export default class RegistrationDoneRoute extends PageRoute {
  trackingName = 'registration/done afterModel()';

  afterModel() {
    this.trackVisit();
  }
}
