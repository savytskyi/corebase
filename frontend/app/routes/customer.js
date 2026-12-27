import { initAnalytics } from 'frontend/utils/analytics';
import PageRoute from 'frontend/lib/page-route';

export default class CustomerRoute extends PageRoute {
  trackingName = 'customer.js beforeModel()';

  beforeModel() {
    initAnalytics();
    this.trackVisit();
  }

  model({ business_url_handle }) {
    return { businessUrlHandle: business_url_handle };
  }
}
