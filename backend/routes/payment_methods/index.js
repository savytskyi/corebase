const Router = require('koa-router');
const {attributesOf} = require('../../utils/http');
const {z, validate, id, integer, string, filled, paymentType} = require('../../utils/validation');
const PaymentMethodsModel = require('../../models/payment_methods');
const {authRouteMiddleware} = require('../../controllers/users/auth');
const {objectToEmber, arrayToEmber} = require('../../models/ember');
const {track} = require('../../utils/analytics');

const router = new Router({prefix: '/payment-methods'});
const TYPE = 'payment_method';

const createSchema = z.object({
    business_id: id,
    stripe_payment_method_id: filled(),
    payment_method_type: paymentType,
    last_digits: string().nullish(),
    is_stripe_default: z.boolean().nullish(),
});
const intentSchema = z.object({business_id: id, booking_id: id, payment_method_id: filled()});
// The price as the customer has seen it: nobody is charged another one.
const createIntentSchema = intentSchema.extend({amount_in_cents: integer(1)});
const confirmSchema = intentSchema.extend({payment_intent_id: filled(), local_payment_method_id: id});

router.get('/', authRouteMiddleware, async (ctx) => {
    const {business_id} = validate(z.object({business_id: id}), ctx.query);
    const methods = await PaymentMethodsModel.getAll(ctx.state.user, business_id);
    track('GET /payment-methods', ctx.state.user);
    ctx.body = {status: 'success', data: arrayToEmber(methods, TYPE)};
});

router.get('/:id', authRouteMiddleware, async (ctx) => {
    const method = await PaymentMethodsModel.getById(ctx.params.id, ctx.state.user);
    track('GET /payment-methods/:id', ctx.state.user);
    ctx.body = {status: 'success', data: objectToEmber(method, TYPE)};
});

router.post('/', authRouteMiddleware, async (ctx) => {
    const method = await PaymentMethodsModel.create(attributesOf(ctx, createSchema), ctx.state.user);
    track('POST /payment-methods', ctx.state.user);
    ctx.status = 201;
    ctx.body = {status: 'success', data: objectToEmber(method, TYPE)};
});

router.delete('/:id', authRouteMiddleware, async (ctx) => {
    await PaymentMethodsModel.deleteById(ctx.params.id, ctx.state.user);
    track('DELETE /payment-methods', ctx.state.user);
    ctx.status = 204;
});

router.post('/:id/stripe-create-payment-intent', authRouteMiddleware, async (ctx) => {
    const {booking_id, payment_method_id, business_id, amount_in_cents} = validate(createIntentSchema, ctx.request.body);
    const intent = await PaymentMethodsModel.createPaymentIntent(booking_id, payment_method_id, business_id,
        amount_in_cents, ctx.state.user);
    track('GET /payment-methods/stripe-create-payment-intent', ctx.state.user);
    ctx.body = intent;
});

router.post('/:id/stripe-confirm-payment-intent', authRouteMiddleware, async (ctx) => {
    const {payment_intent_id, payment_method_id, booking_id, local_payment_method_id, business_id} =
        validate(confirmSchema, ctx.request.body);
    const intent = await PaymentMethodsModel.confirmPaymentIntent(payment_intent_id, payment_method_id, booking_id,
        local_payment_method_id, business_id, ctx.state.user);
    track('GET /payment-methods/stripe-confirm-payment-intent', ctx.state.user);
    ctx.body = intent;
});

module.exports = router;
