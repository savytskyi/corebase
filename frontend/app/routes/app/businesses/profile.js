import { service } from '@ember/service';
import { hash } from 'rsvp';
import PageRoute from 'frontend/lib/page-route';
import updateCss from 'frontend/utils/update-css';

export default class BusinessesProfileRoute extends PageRoute {
  @service currentBusiness;

  trackingName = 'businesses/profile model()';

  async model({ business_id }) {
    this.trackVisit();
    this.currentBusiness.enter(business_id);
    const { business, users } = await hash({
      business: this.store.findRecord('business', business_id),
      users: this.store.query('user', { id: 'me', business_id }),
    });
    const { app_mode } = this.paramsFor('app');
    return { business, user: users.slice()[0], app_mode };
  }

  afterModel({ business, user }) {
    this.currentBusiness.setRoles(user);
    if (user) {
      this.rollbar.identify({ id: user.id });
    }
    updateCss(business);
  }

  deactivate() {
    this.currentBusiness.leave();
  }
}
