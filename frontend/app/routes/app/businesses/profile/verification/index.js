import { action } from '@ember/object';
import BusinessRoute from 'frontend/lib/business-route';

export default class VerificationIndexRoute extends BusinessRoute {
  trackingName = 'verification/index model()';
  currentPage = 'Business Verifications';
  requiredRole = 'isOwnerOrAbove';

  setupController(controller, model) {
    super.setupController(controller, model);
    controller.selectCountry(model.business.country);
  }

  @action
  refreshRouterModel() {
    this.refresh();
  }
}
