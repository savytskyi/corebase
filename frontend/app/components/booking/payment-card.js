import Component from '@glimmer/component';
import { service } from '@ember/service';
import { action } from '@ember/object';
import { tracked } from '@glimmer/tracking';
import errorMessage from 'frontend/utils/error-message';
import payWithStripe from 'frontend/utils/pay-with-stripe';

export default class PaymentCardComponent extends Component {
  @service api;
  @service features;

  @tracked errorMessage;
  @tracked selectedPaymentMethod = null;
  @tracked isLoading = false;

  // Cards that were added on this page.
  @tracked newCards = [];

  get cards() {
    return [...(this.args.paymentMethods?.slice() ?? []), ...this.newCards];
  }

  get canPay() {
    const { booking, user } = this.args;
    return (
      booking.paymentState === 'unpaid' &&
      booking.customerId === Number(user?.id)
    );
  }

  get acceptsCards() {
    return Boolean(
      this.features.cardPayments && this.args.business.isCardPaymentsAvailable,
    );
  }

  // The card, if it belongs to whoever is looking.
  get paidWith() {
    const id = this.args.booking.finalTransaction?.paymentMethodId;
    return id && this.cards.find((card) => Number(card.id) === id);
  }

  @action
  onCardAdd(card) {
    this.newCards = [...this.newCards, card];
    this.selectedPaymentMethod = card;
  }

  @action
  onPaymentMethodChange(paymentMethod) {
    this.selectedPaymentMethod = paymentMethod;
  }

  @action
  async retryPayment() {
    if (!this.selectedPaymentMethod) {
      alert('Please select a payment method first');
      return;
    }
    await this.change(() =>
      payWithStripe(this.api, {
        booking: this.args.booking,
        paymentMethod: this.selectedPaymentMethod,
        business: this.args.business,
        amountInCents: this.args.booking.totalPrice,
      }),
    );
  }

  @action
  async payInCash() {
    await this.change(() =>
      this.api.request('PATCH', `/bookings/${this.args.booking.id}`, {
        data: { attributes: { payment_method_type: 'cash' } },
      }),
    );
  }

  // Cancelling again finishes a refund that did not work out.
  @action
  async retryRefund() {
    await this.change(() =>
      this.api.request('DELETE', `/bookings/${this.args.booking.id}`),
    );
  }

  async change(work) {
    this.errorMessage = null;
    this.isLoading = true;
    try {
      await work();
    } catch (error) {
      console.error(error);
      this.errorMessage = errorMessage(error);
    }
    // Shows what the server knows by now, also after a payment that failed.
    await this.args.booking.reload().catch((error) => console.error(error));
    this.isLoading = false;
  }
}
