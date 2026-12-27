import Component from '@glimmer/component';
import { action } from '@ember/object';

export default class CreateCustomerModalComponent extends Component {
  @action
  onCustomerCreate(customer) {
    const element = document.getElementById('new-customer-modal');
    window.bootstrap.Modal.getInstance(element)?.hide();
    this.args.onCustomerCreate(customer);
  }
}
