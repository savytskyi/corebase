import Component from '@glimmer/component';
import { action } from '@ember/object';
import { tracked } from '@glimmer/tracking';
import { sortBy } from 'frontend/utils/list-records';

// Base of the lists with a sortable and filterable column per related record.
// Subclasses say what is listed: a getter `filtered`, and `sortValues` with a
// function per column.
export default class FilteredListComponent extends Component {
  @tracked filter = {};
  @tracked sortKey = 'date';
  @tracked isReversed = false;

  get sorted() {
    return sortBy(
      this.filtered,
      this.sortValues[this.sortKey],
      this.isReversed,
    );
  }

  @action
  setFilter(name, value) {
    this.filter = { ...this.filter, [name]: value };
    this.changed();
  }

  @action
  sort(key) {
    this.isReversed =
      this.sortKey === key ? !this.isReversed : this.startsReversed(key);
    this.sortKey = key;
    this.changed();
  }

  // Whether the first click on a column sorts it in descending order.
  startsReversed() {
    return false;
  }

  // For lists that the server filters and sorts.
  changed() {}
}
