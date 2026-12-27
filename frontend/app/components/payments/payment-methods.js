import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { action } from '@ember/object';
import errorMessage from 'frontend/utils/error-message';

export default class PaymentMethodsComponent extends Component {
  @tracked loadingRemoveCard = false;

  @action
  async removeCard(obj) {
    this.loadingRemoveCard = true;
    try {
      await obj.destroyRecord();
    } catch (e) {
      console.error(e);
      obj.rollbackAttributes();
      alert('Failed to remove payment method: ' + errorMessage(e));
    }
    this.loadingRemoveCard = false;
  }
}
