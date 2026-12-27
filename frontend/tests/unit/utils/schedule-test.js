import { module, test } from 'qunit';
import validateSchedule, { copySchedule } from 'frontend/utils/schedule';

module('Unit | Utility | schedule', function () {
  test('reports half-filled and reversed times', function (assert) {
    assert.ok(validateSchedule({ monday1Start: '08:00' }).includes('End time'));
    assert.ok(
      validateSchedule({ friday2End: '08:00' }).includes('friday has an End'),
    );
    assert.ok(
      validateSchedule({
        sunday1Start: '10:00',
        sunday1End: '09:00',
      }).includes('earlier'),
    );
  });

  test('moves timeframes to the front of the day', function (assert) {
    const schedule = {
      monday2Start: '08:00',
      monday2End: '12:00',
      monday3Start: '13:00',
      monday3End: '18:00',
    };

    assert.strictEqual(validateSchedule(schedule), null);
    assert.deepEqual(schedule, {
      monday1Start: '08:00',
      monday1End: '12:00',
      monday2Start: '13:00',
      monday2End: '18:00',
      monday3Start: null,
      monday3End: null,
    });
  });

  test('does not touch a schedule that is in order', function (assert) {
    const schedule = Object.freeze({
      monday1Start: '08:00',
      monday1End: '12:00',
    });

    assert.strictEqual(validateSchedule(schedule), null);
  });

  test('copies all timeframes, including the empty ones', function (assert) {
    const copy = { tuesday1Start: '10:00' };
    copySchedule({ monday1Start: '08:00', tuesday1Start: null }, copy);

    assert.strictEqual(copy.monday1Start, '08:00');
    assert.strictEqual(copy.tuesday1Start, null);
  });
});
