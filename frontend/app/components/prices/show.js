import Component from '@glimmer/component';
import formatPrice from 'frontend/utils/format-price';

export default class PricesShowComponent extends Component {
  get price() {
    return formatPrice(this.args.price, this.args.currency);
  }
}
