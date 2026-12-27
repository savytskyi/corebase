import { module, test } from 'qunit';
import { setupTest } from 'frontend/tests/helpers';
import { choices, filterReviews, sortBy } from 'frontend/utils/list-records';

module('Unit | Utility | list-records', function (hooks) {
  setupTest(hooks);

  hooks.beforeEach(function () {
    this.store = this.owner.lookup('service:store');
    this.service = this.store.push({
      data: { type: 'service', id: '7', attributes: {} },
    });
  });

  test('reviews by service, also when they have none', function (assert) {
    const review = this.store.createRecord('review', {
      services: [this.service],
    });
    const without = this.store.createRecord('review', {});

    assert.deepEqual(
      filterReviews([review, without], { service: this.service }),
      [review],
    );
    assert.strictEqual(filterReviews([review, without], {}).length, 2);
  });

  test('reviews by the day of the booking at its venue', function (assert) {
    const reviewAt = (timezoneName, startAt) =>
      this.store.createRecord('review', {
        venue: this.store.createRecord('venue', { timezoneName }),
        booking: this.store.createRecord('booking', {
          startAt: new Date(startAt),
        }),
      });
    // The same moment is two days apart.
    const ahead = reviewAt('Pacific/Kiritimati', '2030-05-06T10:30:00Z');
    const behind = reviewAt('Pacific/Pago_Pago', '2030-05-06T10:30:00Z');
    const without = this.store.createRecord('review', {});
    const on = (day) =>
      filterReviews([ahead, behind, without], { date: new Date(2030, 4, day) });
    assert.deepEqual(on(5), [behind]);
    assert.deepEqual(on(6), []);
    assert.deepEqual(on(7), [ahead]);
  });

  test('sorting puts missing values first and compares numbers as numbers', function (assert) {
    const list = [10, 9, null].map((rating) => ({ rating }));
    const ratings = (records) => records.map((record) => record.rating);

    assert.deepEqual(ratings(sortBy(list, (r) => r.rating)), [null, 9, 10]);
    assert.deepEqual(ratings(sortBy(list, (r) => r.rating, true)), [
      10,
      9,
      null,
    ]);
  });

  test('choices are distinct and skip what is not set', function (assert) {
    assert.deepEqual(choices([this.service, null, this.service]), [
      this.service,
    ]);
  });
});
