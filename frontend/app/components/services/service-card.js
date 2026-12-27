import Component from '@glimmer/component';

export default class ServiceCardComponent extends Component {
  get price() {
    const { bookingItem } = this.args;
    if (bookingItem.priceInCents != null) return bookingItem.priceInCents;
    const service = bookingItem.service;
    return service?.get ? service.get('priceInCents') : service?.priceInCents;
  }

  get readableIndex() {
    return (this.args.index ?? 0) + 1;
  }
}
