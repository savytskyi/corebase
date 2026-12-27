import ENV from 'frontend/config/environment';
import loadScript from 'frontend/utils/load-script';

// Stripe's own script, acting for the connected account of the business.
export default async function stripeFor(business) {
  const key = ENV.APP.stripe_publishable_key;
  if (!key) {
    throw new Error('Card payments are not set up in this web app');
  }
  if (!window.Stripe) {
    await loadScript('https://js.stripe.com/v3/');
  }
  return window.Stripe(key, { stripeAccount: business.stripeAccountId });
}
