import Component from '@glimmer/component';
import { service } from '@ember/service';
import { action } from '@ember/object';

export default class CustomerSelectionComponent extends Component {
  @service currentBusiness;
  @service store;

  // @customers are only the first ones by name.
  @action
  search(search) {
    return this.store.query('user', {
      business_id: this.args.booking.businessId,
      is_customer: true,
      search,
    });
  }

  @action
  updateCustomer(customer) {
    this.args.booking.customer = customer;
    this.args.booking.customerId = customer?.id ?? null;
  }
}
