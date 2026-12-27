import { module, test } from 'qunit';
import { setupTest } from 'frontend/tests/helpers';

const REFUSAL = {
  error: 'Please enter your current password',
  code: 'current_password_required',
};

// Changes to where the money goes need the password once the sign-in is a while ago.
module('Unit | Controller | payout password', function (hooks) {
  setupTest(hooks);

  hooks.beforeEach(function () {
    this.alert = window.alert;
    this.open = window.open;
    window.alert = () => {};
    window.open = () => null;
  });
  hooks.afterEach(function () {
    window.alert = this.alert;
    window.open = this.open;
  });

  test('removing a payout account', async function (assert) {
    const store = this.owner.lookup('service:store');
    const adapter = store.adapterFor('payout-method');
    const requests = [];
    let isRefused = true;
    adapter.ajax = async (url, method, { data } = {}) => {
      requests.push([url.split('/').slice(-2).join('/'), method, data]);
      if (isRefused) {
        throw Object.assign(new Error('Forbidden'), { payload: REFUSAL });
      }
    };
    store.push({ data: { id: '7', type: 'payout-method', attributes: {} } });
    const payout = store.peekRecord('payout-method', '7');
    const controller = this.owner.lookup(
      'controller:app/businesses/profile/payouts/index',
    );
    controller.model = { payoutMethods: [payout] };

    await controller.removePayout(payout);
    assert.true(controller.askPassword);
    assert.strictEqual(controller.allPayouts.length, 1);

    isRefused = false;
    controller.updateCurrentPassword({ target: { value: 'secret' } });
    await controller.removePayout(payout);
    assert.deepEqual(requests, [
      ['payout-methods/7', 'DELETE', undefined],
      ['payout-methods/7', 'DELETE', { current_password: 'secret' }],
    ]);
    assert.false(controller.askPassword);
    assert.strictEqual(controller.currentPassword, '');
    assert.strictEqual(controller.allPayouts.length, 0);
  });

  test('opening the Stripe account', async function (assert) {
    const controller = this.owner.lookup(
      'controller:app/businesses/profile/verification/index',
    );
    const passwords = [];
    let isRefused = true;
    controller.api = {
      async post(path, body) {
        passwords.push(body.current_password);
        if (isRefused) {
          throw Object.assign(new Error(REFUSAL.error), REFUSAL);
        }
        return { url: 'https://stripe.test' };
      },
    };
    controller.model = { business: { id: '1' } };

    await controller.connectStripe();
    assert.true(controller.askPassword);
    assert.strictEqual(controller.redirectUrl, null);

    isRefused = false;
    controller.updateCurrentPassword({ target: { value: 'secret' } });
    await controller.connectStripe();
    assert.deepEqual(passwords, [undefined, 'secret']);
    assert.strictEqual(controller.redirectUrl, 'https://stripe.test');
    assert.false(controller.askPassword);
  });
});
