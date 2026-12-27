import Model, { attr, belongsTo, hasMany } from '@ember-data/model';
import { service } from '@ember/service';

export default class BookingModel extends Model {
  @service store;

  @attr('number') businessId;
  @attr('number') venueId;
  @attr('number') customerId;
  @attr('string') comments;
  @attr('date') startAt;
  @attr('date') endAt;
  @attr('date') createdAt;
  @attr('date') updatedAt;
  @attr('string') paymentMethodType;
  // Where the payment stands. The server works it out: 'cash', 'unpaid',
  // 'processing' (charged; Stripe has not reported it yet), 'paid',
  // 'refund_pending', 'refunded', 'refund_failed' or 'not_charged'.
  @attr('string') paymentState;
  // Until when an unpaid booking keeps its time; then the server cancels it.
  @attr('date') paymentDueAt;
  @attr('string') stripeRefundId;
  @attr('number') cancelledByUserId;
  @attr('number') amountInCents;
  @attr('date') cancelledAt;
  @attr('number') transactionId;
  @attr('string') paymentMethodId;
  // Relations:
  @hasMany('bookingItem', { async: false, inverse: 'booking' }) bookingItems;
  @belongsTo('business', { async: true, inverse: 'bookings' }) business;
  @belongsTo('venue', { async: true, inverse: 'bookings' }) venue;
  @belongsTo('review', { async: true, inverse: 'booking' }) review;
  @belongsTo('user', { async: true, inverse: null }) customer;
  @belongsTo('user', { async: true, inverse: null }) employee;

  @hasMany('transaction', { async: false, inverse: 'booking' }) transactions;

  get finalTransaction() {
    if (
      this.transactions === null ||
      this.transactions === undefined ||
      this.transactions.length === 0
    ) {
      return null;
    }
    const sortedTransactions = this.transactions
      .slice()
      .sort((a, b) => b.createdAt - a.createdAt);
    return sortedTransactions.find(
      (t) => t.clearedAt !== null && t.clearedAt !== undefined,
    );
  }

  validateAndReturnErrorIfAny() {
    if (this.businessId === null || this.businessId === undefined) {
      return 'Please select the business (company) related to a given booking';
    } else if (this.venueId === null || this.venueId === undefined) {
      return 'Please select the venue related to a given booking';
    } else if (this.customerId === null || this.customerId === undefined) {
      return 'Please select the customer related to a given booking';
    } else if (this.startAt === null || this.startAt === undefined) {
      return "Please select the booking's start date and time";
    } else if (this.endAt === null || this.endAt === undefined) {
      return "Please select the booking's end date and time";
    }
    return null;
  }

  get cashReceipt() {
    return this.transactions?.find(
      (payment) => payment.paymentMethodType === 'cash',
    );
  }

  get usesCash() {
    return this.paymentState
      ? this.paymentState === 'cash'
      : Boolean(this.cashReceipt) || this.paymentMethodType === 'cash';
  }

  // What was agreed when it was booked, or what the chosen services cost by now.
  get totalPrice() {
    if (
      !this.isNew &&
      this.amountInCents !== null &&
      this.amountInCents !== undefined
    ) {
      return this.amountInCents;
    }
    return this.bookingItems.reduce((total, item) => {
      // The relation may not be loaded for an item that was just added.
      const service = item.service?.get('id')
        ? item.service
        : this.store.peekRecord('service', item.serviceId);
      return total + (service?.get('priceInCents') ?? 0);
    }, 0);
  }

  // Nobody cancelled it: it was not paid in time.
  get hasExpired() {
    return Boolean(
      this.cancelledAt && this.paymentDueAt && !this.cancelledByUserId,
    );
  }

  get isPastBooking() {
    return this.endAt < new Date();
  }

  get firstImageUrl() {
    const [item] = this.bookingItems?.slice() ?? [];
    return (
      item?.get('service.imageUrl') ??
      item?.get('employee.imageUrl') ??
      this.venue?.get('imageUrl')
    );
  }
}
