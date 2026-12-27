import Component from '@glimmer/component';
import { action } from '@ember/object';
import { tracked } from '@glimmer/tracking';

const OPPOSITE = { top: 'bottom', right: 'left', bottom: 'top', left: 'right' };

// A button that opens a calendar beside it. @onSelect gets the chosen day, or
// null when it is reset.
export default class DatePopoverComponent extends Component {
  @tracked isOpen = false;

  button = null;
  stopPlacing = null;

  @action
  setButton(element) {
    this.button = element;
  }

  @action
  toggle() {
    this.isOpen = !this.isOpen;
  }

  @action
  select([day]) {
    this.args.onSelect(day);
  }

  @action
  reset() {
    this.args.onSelect(null);
  }

  // Follows the button, also when the calendar is drawn and changes the size.
  @action
  startPlacing(popover) {
    this.stopPlacing = window.FloatingUIDOM.autoUpdate(
      this.button,
      popover,
      () => this.place(popover),
    );
  }

  async place(popover) {
    const arrow = popover.querySelector('.calendar-arrow');
    const { computePosition, flip, shift, offset, ...middleware } =
      window.FloatingUIDOM;
    const { x, y, placement, middlewareData } = await computePosition(
      this.button,
      popover,
      {
        placement: 'top',
        strategy: 'fixed',
        middleware: [
          flip(),
          offset(25),
          shift({ padding: 8, crossAxis: true }),
          middleware.arrow({ element: arrow }),
        ],
      },
    );
    Object.assign(popover.style, { left: `${x}px`, top: `${y}px` });
    const px = (value) => (value === undefined ? '' : `${value}px`);
    Object.assign(arrow.style, {
      right: '',
      bottom: '',
      left: px(middlewareData.arrow.x),
      top: px(middlewareData.arrow.y),
      [OPPOSITE[placement.split('-')[0]]]: '-10px',
    });
  }
}
