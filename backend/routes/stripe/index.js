const Router = require('koa-router');
const stripe = require('../../utils/stripe');
const {webhookSecretName} = require('../../utils/stripe_config');
const {ValidationError} = require('../../utils/errors');
const StripeEventsModel = require('../../models/stripe_events');

const router = new Router({prefix: '/stripe'});

const webhookSecret = process.env[webhookSecretName()]?.trim();

function verifiedEvent(ctx) {
    try {
        return stripe.webhooks.constructEvent(ctx.request.rawBody, ctx.request.header['stripe-signature'], webhookSecret);
    } catch {
        throw new ValidationError('The signature of this event is not valid');
    }
}

// Events of the businesses' connected accounts. Stripe repeats one that is answered with an error.
router.post('/connect', async (ctx) => {
    await StripeEventsModel.applyEvent(verifiedEvent(ctx));
    ctx.body = {};
});

module.exports = router;
