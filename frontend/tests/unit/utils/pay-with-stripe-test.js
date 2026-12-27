import { module, test } from 'qunit';
import ENV from 'frontend/config/environment';
import payWithStripe from 'frontend/utils/pay-with-stripe';

const details = {
  booking: { id: '1' },
  paymentMethod: { id: '2', stripePaymentMethodId: 'pm_1' },
  business: { id: '3', stripeAccountId: 'acct_1' },
  amountInCents: 1500,
};

// An API that creates an intent and answers the confirmations in turn.
function fakeApi(...statuses) {
  const paths = [];
  const bodies = [];
  return {
    paths,
    bodies,
    async post(path, body) {
      paths.push(path.split('/').pop());
      bodies.push(body);
      return paths.length === 1
        ? { id: 'pi_1', client_secret: 'secret' }
        : { status: statuses.shift() };
    },
  };
}

module('Unit | Utility | pay-with-stripe', function () {
  test('money that is on its way counts as paid', async function (assert) {
    for (const status of ['succeeded', 'processing']) {
      const api = fakeApi(status);
      await payWithStripe(api, details);
      assert.deepEqual(api.paths, [
        'stripe-create-payment-intent',
        'stripe-confirm-payment-intent',
      ]);
      // The price that was shown, so that no other one is charged.
      assert.strictEqual(api.bodies[0].amount_in_cents, 1500);
    }
  });

  test('after the bank approved, the server says what became of the payment', async function (assert) {
    const { Stripe } = window;
    const key = ENV.APP.stripe_publishable_key;
    ENV.APP.stripe_publishable_key = 'pk_test_mock';
    // Stripe charges the card by itself; no second confirmation is asked for.
    window.Stripe = () => ({
      handleNextAction: async () => ({
        paymentIntent: { status: 'succeeded' },
      }),
    });
    try {
      const api = fakeApi('requires_action', 'succeeded');
      await payWithStripe(api, details);
      assert.strictEqual(api.paths.length, 3);
      await assert.rejects(
        payWithStripe(fakeApi('requires_action', 'canceled'), details),
        /not completed/,
      );
    } finally {
      window.Stripe = Stripe;
      ENV.APP.stripe_publishable_key = key;
    }
  });

  test('a payment that did not go through is reported', async function (assert) {
    await assert.rejects(
      payWithStripe(fakeApi('requires_payment_method'), details),
      /not completed/,
    );
  });
});
