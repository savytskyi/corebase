import BusinessRoute from 'frontend/lib/business-route';
import { hash } from 'rsvp';

export default class AdminsDetailsRoute extends BusinessRoute {
  currentPage = 'Manage Admins';
  requiredRole = 'isOwnerOrAbove';

  model() {
    let { admin_id } = this.paramsFor('app.businesses.profile.admins.details');

    return hash({
      user: this.store.findRecord('user', admin_id),
      businessId: this.businessId,
      business: this.business,
      me: this.user,
    });
  }
}
