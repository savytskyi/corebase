import Model, { attr, belongsTo } from '@ember-data/model';

export default class Transaction extends Model {
  @attr('number') businessId;
  @attr('number') userId;
  @attr('number') bookingId;
  @attr('number') paymentMethodId;
  @attr('number') amountInCents;
  @attr('string') stripeStatus;
  @attr('string') stripePaymentIntentId;
  @attr('string') stripePaymentMethodId;
  @attr('string') stripeReceiptUrl;
  @attr('string') stripeChargeId;
  @attr('boolean') stripeCleared;
  @attr('date') createdAt;
  @attr('date') clearedAt;
  @attr('string') paymentMethodType;
  get isGivenBack() {
    return ['refunded', 'refund_pending'].includes(this.stripeStatus);
  }

  @belongsTo('business', { async: true, inverse: null }) business;
  @belongsTo('user', { async: true, inverse: null }) user;
  @belongsTo('booking', { async: true, inverse: 'transactions' }) booking;
  @belongsTo('paymentMethod', { async: true, inverse: null }) paymentMethod;
}
