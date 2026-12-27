import CustomerRoute from 'frontend/lib/customer-route';

export default class CustomerHomeIndexRoute extends CustomerRoute {
  beforeModel() {
    this.router.transitionTo('customer.customer-home.venues.index');
  }
}
