import Component from '@glimmer/component';
import { action } from '@ember/object';
import { statesOf } from 'frontend/data/countries';

export default class StateSelector extends Component {
  get states() {
    return statesOf(this.args.country);
  }

  get selectedState() {
    return this.states.find((state) => state.code === this.args.currentState);
  }

  get shouldShowPicker() {
    return this.states.length > 0;
  }

  @action
  onStateChange(state) {
    this.args.onStateChange?.(state.code);
  }
}
