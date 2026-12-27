// The connected-account webhook is required for new card payments to settle reliably.
const webhookSecretName = (env = process.env) => env.NODE_ENV === 'development'
    ? 'STRIPE_WEBHOOK_SECRET' : 'STRIPE_WEBHOOK_SECRET_CONNECTED_ACC';
const hasStripeCredentials = (env = process.env) => Boolean(env.STRIPE_SECRET?.trim());
const stripeReady = (env = process.env) => hasStripeCredentials(env) && Boolean(env[webhookSecretName(env)]?.trim());

module.exports = {webhookSecretName, hasStripeCredentials, stripeReady};
