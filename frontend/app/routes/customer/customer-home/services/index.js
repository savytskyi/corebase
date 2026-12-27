import CustomerRoute from 'frontend/lib/customer-route';

// There is no list of its own: services are reached from their venue.
export default class CustomerServicesIndexRoute extends CustomerRoute {
  beforeModel() {
    this.router.replaceWith('customer.customer-home.venues.index');
  }
}
