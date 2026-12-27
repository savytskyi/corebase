import BusinessRoute from 'frontend/lib/business-route';
import { hash } from 'rsvp';

export default class TransactionsDetailsRoute extends BusinessRoute {
  currentPage = 'Manage Transactions';
  trackingName = 'transactions/details model()';
  requiredRole = 'isManagerOrAbove';

  model() {
    let { transaction_id } = this.paramsFor(
      'app.businesses.profile.transactions.details',
    );

    return hash({
      transaction: this.store.findRecord('transaction', transaction_id, {
        include: ['user', 'paymentMethod'],
      }),
      business: this.store.findRecord('business', this.businessId, {
        include: ['managers', 'employees'],
      }),
    }).then(async (result) => {
      result.booking = await this.store.findRecord(
        'booking',
        result.transaction.bookingId,
        {
          include: [
            'booking_items',
            'booking_items.employee',
            'booking_items.service',
          ],
        },
      );
      return result;
    });
  }
}
