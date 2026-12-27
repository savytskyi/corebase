import BusinessRoute from 'frontend/lib/business-route';
import { hash } from 'rsvp';

export default class ManagersDetailsUpdateRoute extends BusinessRoute {
  currentPage = 'Managers';
  requiredRole = 'isAdminOrAbove';

  model() {
    let { manager_id } = this.paramsFor(
      'app.businesses.profile.managers.details',
    );

    return hash({
      me: this.user,
      user: this.store.findRecord('user', manager_id, {
        include: ['venues'],
      }),
      venues: this.store.query('venue', {
        business_id: this.businessId,
      }),
      businessId: this.businessId,
      business: this.business,
    }).then((result) => {
      result.user.tempBusinessId = this.businessId;
      return result;
    });
  }
}
