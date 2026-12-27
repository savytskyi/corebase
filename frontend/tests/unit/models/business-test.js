import { module, test } from 'qunit';
import { setupTest } from 'frontend/tests/helpers';

module('Unit | Model | business', function (hooks) {
  setupTest(hooks);

  test('it has no approval or subscription state', function (assert) {
    let store = this.owner.lookup('service:store');
    let model = store.createRecord('business', {});
    let attributes = model.constructor.attributes;

    assert.notOk(attributes.has('isApproved'));
    assert.notOk(attributes.has('subscriptionActive'));
    assert.ok(attributes.has('isCashPaymentsAvailable'));
    assert.ok(attributes.has('stripeAccountId'));
  });
});
