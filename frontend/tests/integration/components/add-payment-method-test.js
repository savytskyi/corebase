import { module, test } from 'qunit';
import { setupRenderingTest } from 'frontend/tests/helpers';
import { render } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';

module(
  'Integration | Component | payments/add-payment-method',
  function (hooks) {
    setupRenderingTest(hooks);

    test('a business without Stripe offers cash only', async function (assert) {
      this.set('business', {
        id: '1',
        stripeAccountId: null,
        isCashPaymentsAvailable: true,
      });

      await render(hbs`<Payments::AddPaymentMethod
      @business={{this.business}}
      @showUnavailableMessage={{true}}
    />`);

      assert.dom('#card-element').doesNotExist();
      assert.dom().includesText('You can book and pay in cash');

      this.set('business', { id: '1', isCashPaymentsAvailable: false });
      assert.dom().doesNotIncludeText('cash');
    });
  },
);
