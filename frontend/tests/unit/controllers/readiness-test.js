import { module, test } from 'qunit';
import { setupTest } from 'frontend/tests/helpers';

module('Unit | Controller | readiness', function (hooks) {
  setupTest(hooks);

  test('a complete cash-only business has every section done but payments', function (assert) {
    let controller = this.owner.lookup(
      'controller:app/businesses/profile/readiness/index',
    );
    let filled = { get: () => 'x' };
    let venue = { get: () => 'x' };
    controller.model = {
      business: { get: () => 'x', imageUrl: 'x' },
      venues: [venue],
      services: [filled],
      managers: [{}],
      employees: [{ id: '1' }],
      employeeSchedules: [{ employeeId: 1 }],
      payoutMethods: [],
      faqs: [{}],
      legal_documents: [
        { privacyPolicy: 'x', termsOfService: 'x', aboutBusiness: 'x' },
      ],
    };

    const { businessDone, venuesDone, servicesDone, usersDone, paymentsDone } =
      controller;
    assert.strictEqual(businessDone, 4);
    assert.strictEqual(venuesDone, controller.locationsRequired ? 4 : 3);
    assert.strictEqual(servicesDone, 2);
    assert.strictEqual(usersDone, 3);
    assert.strictEqual(paymentsDone, 0);
  });
});
