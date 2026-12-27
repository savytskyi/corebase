import Model, { attr } from '@ember-data/model';

export default class PayoutMethod extends Model {
  @attr('number') businessId;
  @attr('number') userId;
  @attr('string') stripePayoutMethodToken;
  @attr('string') stripeExternalAccountId;
  @attr('string') lastDigits;
  @attr('string') accountHolderName;
  @attr('string') accountHolderType;
  @attr('string') country;
  @attr('string') currency;
  @attr('string') paymentMethodType;
  @attr('string') currentPassword; // only sent when a new one is saved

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
