import { module, test } from 'qunit';
import {
  averageRating,
  removeAfterConfirmation,
  sortedByName,
} from 'frontend/utils/records';

module('Unit | Utility | records', function (hooks) {
  hooks.beforeEach(function () {
    const { alert, confirm } = window;
    this.restore = () => Object.assign(window, { alert, confirm });
    this.alerts = [];
    window.alert = (text) => this.alerts.push(text);
    window.confirm = () => this.isConfirmed;
  });

  hooks.afterEach(function () {
    this.restore();
  });

  test('sorts by name, without duplicates', function (assert) {
    const b = { id: '1', fullName: 'B' };
    const a = { id: '2', fullName: 'A' };
    const nameless = { id: '3' };

    assert.deepEqual(sortedByName([b, a, b, nameless]), [nameless, a, b]);
    assert.deepEqual(sortedByName(undefined), []);
  });

  test('average rating', function (assert) {
    assert.strictEqual(averageRating([]), 'N/A');
    assert.strictEqual(averageRating([{ rating: 4 }, { rating: 5 }]), '4.5');
  });

  test('a record is only removed when that is confirmed', async function (assert) {
    const removed = [];
    const record = { destroyRecord: async () => removed.push('removed') };

    this.isConfirmed = false;
    await removeAfterConfirmation(record, 'Venue');
    assert.deepEqual(removed, []);

    this.isConfirmed = true;
    await removeAfterConfirmation(record, 'Venue');
    assert.deepEqual(removed, ['removed']);
  });

  test('a record the server did not remove comes back', async function (assert) {
    const steps = [];
    this.isConfirmed = true;
    await removeAfterConfirmation(
      {
        destroyRecord: async () => {
          throw new Error('Not allowed');
        },
        rollbackAttributes: () => steps.push('rolled back'),
      },
      'Venue',
    );

    assert.deepEqual(steps, ['rolled back']);
    assert.ok(this.alerts[0].includes('Not allowed'));
  });
});
