import Component from '@glimmer/component';
import { action } from '@ember/object';

export default class ReviewsStarsComponent extends Component {
  get stars() {
    const rating = parseFloat(this.args.rating);
    return [1, 2, 3, 4, 5].map((value) => ({
      value,
      className: rating >= value ? 'filled-star' : 'empty-star',
    }));
  }

  @action
  rate(value) {
    this.args.onRatingChange(value);
  }
}
