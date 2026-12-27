import { module, test } from 'qunit';
import { setupTest } from 'frontend/tests/helpers';

const PROFILE = 'controller:app/businesses/profile';

// Saving takes a while, and somebody may have gone to another record by then.
module('Unit | Controller | late answers', function (hooks) {
  setupTest(hooks);

  hooks.beforeEach(function () {
    const store = this.owner.lookup('service:store');
    this.push = (type, id, attributes) =>
      store.push({ data: { type, id, attributes } });
  });

  test('a schedule stays with its employee', function (assert) {
    const controller = this.owner.lookup(
      `${PROFILE}/employees/details/schedule`,
    );
    const model = (id) => ({ user: { id }, businessId: '1', schedules: [] });
    const saved = this.push('employee-schedule', '5', {
      businessId: 1,
      employeeId: 2,
      venueId: 1,
    });
    const shown = this.push('employee-schedule', '6', {
      businessId: 1,
      employeeId: 4,
      venueId: 1,
    });
    controller.model = model('4');
    controller.onSelectVenueAndSchedule(shown, { id: '1' });
    controller.toggleEditMode();
    controller.onDone(saved);
    assert.deepEqual(controller.schedulesArray, []);
    assert.true(controller.isEditable, 'the other one is still edited');

    controller.onDone(shown);
    assert.deepEqual(controller.schedulesArray, [shown]);
    assert.false(controller.isEditable);
    controller.onDone(shown);
    assert.strictEqual(controller.schedulesArray.length, 1);
  });

  test('a card and a bank account stay with their business', function (assert) {
    const cards = this.owner.lookup(
      'controller:customer/customer-home/payment-methods/index',
    );
    const payouts = this.owner.lookup(`${PROFILE}/payouts/index`);
    cards.model = payouts.model = { business: { id: '2' } };
    for (const id of ['1', '2']) {
      cards.onCardAdd(this.push('payment-method', id, { businessId: id }));
      payouts.onPayoutMethodAdd(
        this.push('payout-method', id, { businessId: id }),
      );
    }
    const ids = (records) => records.map(({ id }) => id);
    assert.deepEqual(ids(cards.paymentMethods), ['2']);
    assert.deepEqual(ids(payouts.allPayouts), ['2']);
  });
});
