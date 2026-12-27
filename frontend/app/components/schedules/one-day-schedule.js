import Component from '@glimmer/component';
import { action } from '@ember/object';
import { tracked } from '@glimmer/tracking';
import { timeframesOf } from 'frontend/utils/schedule';

export default class OneDayScheduleComponent extends Component {
  // Timeframes that were added but have no times yet.
  @tracked added = 0;

  get timeframes() {
    const { schedule, day } = this.args;
    const isUsed = ({ startKey, endKey }) =>
      Boolean(schedule[startKey] || schedule[endKey]);
    const all = timeframesOf(day);
    const used = all.findLastIndex(isUsed) + 1;
    return all
      .slice(0, Math.max(used, 1) + this.added)
      .map(({ startKey, endKey }) => ({
        startKey,
        endKey,
        // The time picker does not take undefined.
        start: schedule[startKey] ?? null,
        end: schedule[endKey] ?? null,
      }));
  }

  get canAdd() {
    return this.timeframes.length < 3;
  }

  get isOpen() {
    const { schedule, day } = this.args;
    return timeframesOf(day).some(
      ({ startKey, endKey }) => schedule[startKey] && schedule[endKey],
    );
  }

  @action
  add() {
    this.added++;
  }

  @action
  clear({ startKey, endKey }) {
    this.args.schedule[startKey] = null;
    this.args.schedule[endKey] = null;
    this.added = 0;
  }

  @action
  updateTime(key, _date, time) {
    this.args.schedule[key] = time;
    this.added = 0;
  }
}
