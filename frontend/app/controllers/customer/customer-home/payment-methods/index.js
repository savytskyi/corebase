import Controller from '@ember/controller';
import { action } from '@ember/object';
import { tracked } from '@glimmer/tracking';

export default class CustomerPaymentMethodsIndex extends Controller {
  @tracked newCards = [];

  get paymentMethods() {
    return [
      ...(this.model.paymentMethods?.slice() ?? []),
      ...this.newCards,
    ].filter((card) => !card.isDeleted);
  }

  reset() {
    this.newCards = [];
  }

  @action
  onCardAdd(card) {
    // Saving takes a while: by now another business may be shown.
    if (Number(card.businessId) === Number(this.model.business.id)) {
      this.newCards = [...this.newCards, card];
    }
  }
}
