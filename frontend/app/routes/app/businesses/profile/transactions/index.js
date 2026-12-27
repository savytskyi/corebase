import BusinessRoute from 'frontend/lib/business-route';
import PagedList from 'frontend/lib/paged-list';
import { hash } from 'rsvp';

export default class TransactionsIndexRoute extends BusinessRoute {
  trackingName = 'transactions/index model()';
  currentPage = 'Manage Transactions';
  requiredRole = 'isManagerOrAbove';

  model() {
    return hash({
      business: this.business,
      transactions: new PagedList(this.store, 'transaction', {
        business_id: this.businessId,
        include: ['user', 'paymentMethod', 'booking'],
      }).load(),
    });
  }
}
