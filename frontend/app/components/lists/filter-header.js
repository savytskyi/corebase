import Component from '@glimmer/component';
import { action, get } from '@ember/object';

// A table header cell to filter a list by one of @options. Options are texts or
// records, which show their @labelKey. With @search the server is asked for others.
export default class FilterHeaderComponent extends Component {
  label = (option) =>
    this.args.labelKey ? get(option, this.args.labelKey) : option;

  @action
  clear() {
    this.args.onChange(null);
  }
}
