import Component from '@glimmer/component';
import { service } from '@ember/service';

export default class AddPaymentMethodComponent extends Component {
  @service features;

  // Cards are saved on the business's connected Stripe account; without one
  // (or on a server without Stripe) the business takes cash only.
  get canAddCard() {
    return Boolean(
      this.features.stripeForms && this.args.business?.stripeAccountId,
    );
  }
}
