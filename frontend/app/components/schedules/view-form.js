import Component from '@glimmer/component';
import { DAYS, timeframesOf } from 'frontend/utils/schedule';

export default class SchedulesViewFormComponent extends Component {
  get openDays() {
    const schedule = this.args.objectWithSchedule;
    return DAYS.map((day) => ({
      day,
      timeframes: timeframesOf(day)
        .filter(({ startKey }) => schedule[startKey])
        .map(({ startKey, endKey }) => ({
          start: schedule[startKey],
          end: schedule[endKey],
        })),
    })).filter(({ timeframes }) => timeframes.length > 0);
  }
}
