import Model, { attr } from '@ember-data/model';

export default class PaymentMethod extends Model {
  @attr('number') businessId;
  @attr('number') userId;
  @attr('string') stripePaymentMethodId;
  @attr('string') lastDigits;
  @attr('string') paymentMethodType;

  get readablePaymentMethodType() {
    if (this.paymentMethodType === 'card') {
      return 'Credit Card';
    } else if (this.paymentMethodType === 'iban') {
      return 'Bank Account (IBAN)';
    } else if (this.paymentMethodType === 'sepa') {
      return 'Bank Account (SEPA)';
    } else {
      return this.paymentMethodType;
    }
  }
}
