import { service } from '@ember/service';
import PageRoute from 'frontend/lib/page-route';

const PROFILE = 'app.businesses.profile';

// A staff page of one business, below app.businesses.profile. The server decides
// what a user may do; the role check only keeps them off pages that would fail.
export default class BusinessRoute extends PageRoute {
  @service currentBusiness;

  requiredRole = 'isAdminOrAbove';
  redirectIfNoPermissions = 'app.businesses.profile.bookings';
  // Shown in the header; pages that leave it out keep the previous title.
  currentPage = null;

  get business() {
    return this.modelFor(PROFILE).business;
  }

  get businessId() {
    return this.paramsFor(PROFILE).business_id;
  }

  get user() {
    return this.modelFor(PROFILE).user;
  }

  beforeModel() {
    if (!this.currentBusiness[this.requiredRole]) {
      return this.router.transitionTo(
        this.redirectIfNoPermissions,
        this.businessId,
      );
    }
    if (this.currentPage) {
      this.controllerFor(PROFILE).currentPage = this.currentPage;
    }
    this.trackVisit();
  }
}
