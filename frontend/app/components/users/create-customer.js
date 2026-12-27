import Component from '@glimmer/component';
import { service } from '@ember/service';
import { action } from '@ember/object';
import { tracked } from '@glimmer/tracking';
import errorMessage from 'frontend/utils/error-message';

export default class CreateCustomerComponent extends Component {
  @service store;

  @tracked errorMessage;
  @tracked isLoading = false;
  @tracked newUser = this.store.createRecord('user', { isCustomer: true });

  @action
  async createCustomer() {
    const customer = this.newUser;
    const validationError = customer.validateInvitation();
    if (validationError !== null) {
      alert(validationError);
      return;
    }
    customer.tempBusinessId = this.args.businessId;
    this.errorMessage = null;
    this.isLoading = true;
    try {
      await customer.save();
      alert('Saved!');
      this.args.onCreate?.(customer);
      // The form stays on the page, for the next customer.
      this.newUser = this.store.createRecord('user', { isCustomer: true });
    } catch (error) {
      console.error(error);
      this.errorMessage = errorMessage(error);
      alert('Failed to create a new object. ' + this.errorMessage);
    } finally {
      this.isLoading = false;
    }
  }
}
