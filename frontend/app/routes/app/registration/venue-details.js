import PageRoute from 'frontend/lib/page-route';

export default class RegistrationVenueDetailsRoute extends PageRoute {
  trackingName = 'registration/venue-details afterModel()';

  async model({ businessId }) {
    this.trackVisit();
    const { user } = this.modelFor('app');
    // Asked for again: the app loaded its list before the business was created.
    const businesses = await this.store.query('business', {});
    const venue = this.store.createRecord('venue');
    venue.setDefaultTimezone();
    const selected = businesses.slice().find(({ id }) => id === businessId);
    return { user, venue, businesses, selected };
  }

  setupController(controller, model) {
    super.setupController(controller, model);
    controller.reset();
    if (model.selected) {
      controller.onBusinessChange(model.selected);
    }
  }

  resetController(controller, isExiting) {
    super.resetController(controller, isExiting);
    if (isExiting) controller.businessId = null;
  }
}
