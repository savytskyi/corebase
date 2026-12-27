import { initAnalytics } from 'frontend/utils/analytics';
import PageRoute from 'frontend/lib/page-route';

export default class InviteRoute extends PageRoute {
  trackingName = 'invite beforeModel()';

  beforeModel() {
    initAnalytics();
    this.trackVisit();
  }

  // Without this Ember would look up a business record for `business_id`.
  model({ business_id, email, invite_code }) {
    return { business_id, email, invite_code };
  }

  setupController(controller, model) {
    super.setupController(controller, model);
    controller.identification = model.email;
  }
}
