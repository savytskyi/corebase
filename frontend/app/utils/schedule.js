export const DAYS = [
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
  'sunday',
];

// A day has up to three timeframes: monday1Start, monday1End, monday2Start, ...
export function timeframesOf(day) {
  return [1, 2, 3].map((number) => ({
    startKey: `${day}${number}Start`,
    endKey: `${day}${number}End`,
  }));
}

export function copySchedule(from, to) {
  for (const { startKey, endKey } of DAYS.flatMap(timeframesOf)) {
    to[startKey] = from[startKey];
    to[endKey] = from[endKey];
  }
}

// Returns what is wrong with the schedule of a venue or an employee, or null.
// Also moves the timeframes of a day to the front when one was left out.
export default function validateSchedule(schedule) {
  for (const day of DAYS) {
    const timeframes = timeframesOf(day);
    const filled = [];
    for (const { startKey, endKey } of timeframes) {
      const start = schedule[startKey] ?? null;
      const end = schedule[endKey] ?? null;
      const problem = `Schedule contains an error: ${day}`;
      if (start !== null && end === null) {
        return `${problem} has a Start time, but does not have End time`;
      }
      if (start === null && end !== null) {
        return `${problem} has an End time, but does not have Start time`;
      }
      if (start !== null) {
        if (start >= end) {
          return `${problem} business times seem to be incorrect. Make sure Start time is earlier than End time`;
        }
        filled.push([start, end]);
      }
    }
    timeframes.forEach(({ startKey, endKey }, index) => {
      const [start, end] = filled[index] ?? [null, null];
      if ((schedule[startKey] ?? null) !== start) {
        schedule[startKey] = start;
      }
      if ((schedule[endKey] ?? null) !== end) {
        schedule[endKey] = end;
      }
    });
  }
  return null;
}
