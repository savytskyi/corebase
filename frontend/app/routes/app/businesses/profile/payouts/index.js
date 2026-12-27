import BusinessRoute from 'frontend/lib/business-route';
import { hash } from 'rsvp';
import { action } from '@ember/object';

export default class PayoutsIndexRoute extends BusinessRoute {
  trackingName = 'payouts/index model()';
  currentPage = 'Payouts';
  requiredRole = 'isOwnerOrAbove';

  model() {
    return hash({
      payoutMethods: this.store.query('payoutMethod', {
        business_id: this.business.id,
      }),
      business: this.business,
      user: this.user,
    });
  }

  @action
  refreshRouterModel() {
    this.refresh();
  }
}
