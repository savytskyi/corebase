import { module, test } from 'qunit';
import { setupRenderingTest } from 'frontend/tests/helpers';
import { click, render } from '@ember/test-helpers';
import { setComponentTemplate } from '@ember/component';
import templateOnly from '@ember/component/template-only';
import { hbs } from 'ember-cli-htmlbars';
import Service from '@ember/service';

const card = (id, lastDigits) => ({ id, lastDigits });

module('Integration | Component | booking payment', function (hooks) {
  setupRenderingTest(hooks);

  hooks.beforeEach(function () {
    this.owner.register(
      'service:features',
      class extends Service {
        cardPayments = true;
        stripeForms = true;
      },
    );
    this.requests = [];
    const { requests } = this;
    this.owner.register(
      'service:api',
      class extends Service {
        async request(...request) {
          requests.push(request);
        }
      },
    );
    this.business = {
      stripeAccountId: 'acct_1',
      isCardPaymentsAvailable: true,
      isCashPaymentsAvailable: true,
      currencySymbol: '$',
    };
  });

  module('choosing how to pay', function (hooks) {
    hooks.beforeEach(function () {
      // Stands for Stripe's form: the button saves a card.
      this.owner.register(
        'component:payments/add-payment-method',
        setComponentTemplate(
          hbs`<button type="button" class="add" {{on "click" (fn @onCardAdd @business.nextCard)}}>Add</button>`,
          templateOnly(),
        ),
      );
      this.business.nextCard = card('9', '1881');
      this.booking = { customer: {} };
      this.none = [];
      this.selected = null;
      this.select = (paymentMethod) => this.set('selected', paymentMethod);
      this.show = () =>
        render(hbs`<Booking::Create::PaymentMethods
          @customerMode={{true}}
          @allowCreate={{true}}
          @booking={{this.booking}}
          @business={{this.business}}
          @paymentMethods={{this.none}}
          @downloadedPaymentMethods={{this.none}}
          @selected={{this.selected}}
          @onPaymentMethodSelect={{this.select}}
        />`);
    });

    test('a card that was just added is the one to pay with', async function (assert) {
      await this.show();
      assert.dom('input').hasValue('Cash on arrival');
      await click('.add');
      assert.strictEqual(this.selected.id, '9');
      assert.dom('.ember-power-select-trigger').includesText('*1881');
    });

    test('cash is not offered where the business does not take it', async function (assert) {
      this.business.isCashPaymentsAvailable = false;
      await this.show();
      assert.dom('input').hasValue('Please add a card');
      await click('.add');
      assert.dom('.ember-power-select-clear-btn').doesNotExist();
    });
  });

  module('where the payment stands', function (hooks) {
    hooks.beforeEach(function () {
      this.user = { id: '3' };
      this.show = async (paymentState, attributes = {}) => {
        this.booking = {
          id: '1',
          customerId: 3,
          paymentState,
          usesCash: paymentState === 'cash',
          reload: async () => {},
          ...attributes,
        };
        await render(hbs`<Booking::PaymentCard
          @booking={{this.booking}}
          @business={{this.business}}
          @user={{this.user}}
        />`);
      };
    });

    test('every state is told apart', async function (assert) {
      const finalTransaction = { stripeStatus: 'refunded' };
      for (const [state, text] of [
        ['cash', 'Cash on Arrival'],
        ['paid', 'all paid'],
        ['refund_pending', 'refund is on its way'],
        ['refund_failed', 'refund failed'],
        ['not_charged', 'nothing was charged'],
        ['processing', 'being processed'],
        ['unpaid', 'not paid yet'],
      ]) {
        await this.show(state);
        assert.dom().includesText(text);
      }
      // Given back in the Stripe dashboard: the booking itself was not cancelled.
      await this.show('refunded', { finalTransaction, cancelledAt: null });
      assert.dom('.card-body').includesText('refunded');
      assert.dom().doesNotIncludeText('all paid');
      assert.dom().doesNotIncludeText('Pay by card');
    });

    test('it says until when the time is kept', async function (assert) {
      const paymentDueAt = new Date(2027, 0, 5, 14, 30);
      await this.show('unpaid', { paymentDueAt });
      assert.dom().includesText('until Jan 05, 14:30');
      // Bookings from before there was a limit.
      await this.show('unpaid');
      assert.dom().doesNotIncludeText('until');
      await this.show('not_charged', { hasExpired: true });
      assert.dom().includesText('not paid in time');
    });

    test('a cash receipt takes precedence over the earlier card selection', async function (assert) {
      await this.show('cash', {
        paymentMethodType: 'card',
        cashReceipt: { amountInCents: 1800 },
        finalTransaction: { stripeStatus: 'canceled' },
      });
      assert.dom().includesText('Paid in cash');
      assert.dom().includesText('$18.00');
      assert.dom().doesNotIncludeText('Cash on Arrival');
      assert.dom().doesNotIncludeText('Stripe Receipt');
    });

    test('cash instead of a card is offered only where it is taken', async function (assert) {
      await this.show('unpaid');
      assert.dom().includesText('Pay in cash on arrival');
      this.business = { ...this.business, isCashPaymentsAvailable: false };
      await this.show('unpaid');
      assert.dom().doesNotIncludeText('cash');
    });

    test('a refund that failed can be tried again', async function (assert) {
      await this.show('refund_failed');
      await click('.link-button');
      assert.deepEqual(this.requests, [['DELETE', '/bookings/1']]);
    });
  });
});
