import stripeFor from 'frontend/utils/stripe';

// Statuses in which the money is on its way. Stripe reports the charge later.
const MONEY_MOVING = ['succeeded', 'processing'];

// Charges a saved card for a booking. `amountInCents` is the price the customer has
// seen: the server refuses if the booking costs something else by now. The customer
// may be asked to approve the payment with their bank.
export default async function payWithStripe(
  api,
  { booking, paymentMethod, business, amountInCents },
) {
  const path = `/payment-methods/${paymentMethod.id}`;
  const request = {
    booking_id: booking.id,
    payment_method_id: paymentMethod.stripePaymentMethodId,
    business_id: business.id,
  };
  const intent = await api.post(`${path}/stripe-create-payment-intent`, {
    ...request,
    amount_in_cents: amountInCents,
  });
  if (!intent?.id || !intent.client_secret) {
    throw new Error('The payment could not be started');
  }
  const confirm = () =>
    api.post(`${path}/stripe-confirm-payment-intent`, {
      ...request,
      payment_intent_id: intent.id,
      local_payment_method_id: paymentMethod.id,
    });

  let payment = await confirm();
  if (payment?.status === 'requires_action') {
    const stripe = await stripeFor(business);
    const { error } = await stripe.handleNextAction({
      clientSecret: intent.client_secret,
    });
    if (error) {
      throw new Error(error.message || 'The payment was not approved');
    }
    // Stripe has charged the card by now. The server asks what became of it.
    payment = await confirm();
  }
  if (!MONEY_MOVING.includes(payment?.status)) {
    throw new Error('The payment was not completed');
  }
}
