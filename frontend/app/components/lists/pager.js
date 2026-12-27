import Component from '@glimmer/component';
import { action } from '@ember/object';
import errorMessage from 'frontend/utils/error-message';

// Leads through the pages of @list, a PagedList, and says when one fails to load.
export default class PagerComponent extends Component {
  get errorMessage() {
    return errorMessage(this.args.list.error);
  }

  @action
  previous() {
    return this.args.list.show(this.args.list.page - 1);
  }

  @action
  next() {
    return this.args.list.show(this.args.list.page + 1);
  }
}
