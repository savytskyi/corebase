import Component from '@glimmer/component';
import { service } from '@ember/service';
import { tracked } from '@glimmer/tracking';
import { action } from '@ember/object';

// Cash, or a card of the customer. The form holds what was chosen (@selected), because it
// decides how the booking is paid.
export default class BookingPaymentMethodsComponent extends Component {
  @service features;

  @tracked createdPaymentMethods = [];

  // Staff can not charge somebody else's card, so they always agree on cash.
  get acceptsCash() {
    return (
      !this.args.customerMode || this.args.business.isCashPaymentsAvailable
    );
  }

  get acceptsCards() {
    return (
      this.args.customerMode &&
      this.features.cardPayments &&
      this.args.business.isCardPaymentsAvailable
    );
  }

  get canShowPaymentMethods() {
    return this.acceptsCards && this.allPaymentMethods.length > 0;
  }

  get allPaymentMethods() {
    return [
      ...(this.args.paymentMethods?.slice() ?? []),
      ...this.args.downloadedPaymentMethods.slice(),
      ...this.createdPaymentMethods,
    ];
  }

  @action
  onPaymentMethodChange(paymentMethod) {
    this.args.onPaymentMethodSelect(paymentMethod);
  }

  @action
  onCardAdd(paymentMethod) {
    this.createdPaymentMethods = [...this.createdPaymentMethods, paymentMethod];
    // Nobody adds a card here to pay in cash.
    this.args.onPaymentMethodSelect(paymentMethod);
  }
}
