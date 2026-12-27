const Router = require('koa-router');
const {attributesOf} = require('../../utils/http');
const {z, validate, id, string, filled} = require('../../utils/validation');
const PayoutMethodModel = require('../../models/payout_methods');
const {authRouteMiddleware} = require('../../controllers/users/auth');
const {objectToEmber, arrayToEmber} = require('../../models/ember');
const {track} = require('../../utils/analytics');
const {proofOf} = require('../users/proof');

const router = new Router({prefix: '/payout-methods'});
const TYPE = 'payout_method';

// Asked of somebody who signed in a while ago, for every change.
const proof = z.object({current_password: string(1000).nullish()});
// Changing where money goes means adding a new account; only the labels are editable.
const labels = z.object({account_holder_name: filled(), account_holder_type: z.enum(['individual', 'company'])});
const updateSchema = labels.partial().extend(proof.shape);
const createSchema = labels.extend({
    ...proof.shape,
    business_id: id,
    stripe_payout_method_token: filled(),
    country: filled(),
    currency: filled(),
    payment_method_type: filled(),
    last_digits: string().nullish(),
    is_stripe_default: z.boolean().nullish(),
});

router.get('/', authRouteMiddleware, async (ctx) => {
    const {business_id} = validate(z.object({business_id: id}), ctx.query);
    const methods = await PayoutMethodModel.getAll(ctx.state.user, business_id);
    track('GET /payout-methods', ctx.state.user);
    ctx.body = {status: 'success', data: arrayToEmber(methods, TYPE)};
});

router.get('/:id', authRouteMiddleware, async (ctx) => {
    const method = await PayoutMethodModel.getById(ctx.params.id, ctx.state.user);
    track('GET /payout-methods/:id', ctx.state.user);
    ctx.body = {status: 'success', data: objectToEmber(method, TYPE)};
});

router.post('/', authRouteMiddleware, async (ctx) => {
    const {current_password, ...attributes} = attributesOf(ctx, createSchema);
    const method = await PayoutMethodModel.create(attributes, ctx.state.user, proofOf(ctx, current_password));
    track('POST /payout-methods', ctx.state.user);
    ctx.status = 201;
    ctx.body = {status: 'success', data: objectToEmber(method, TYPE)};
});

async function update(ctx) {
    const {current_password, ...changes} = attributesOf(ctx, updateSchema);
    const method = await PayoutMethodModel.updateById(ctx.params.id, changes, ctx.state.user, proofOf(ctx, current_password));
    track('PUT /payout-methods', ctx.state.user);
    ctx.body = {status: 'success', data: objectToEmber(method, TYPE)};
}

router.put('/:id', authRouteMiddleware, update);
router.patch('/:id', authRouteMiddleware, update);

router.delete('/:id', authRouteMiddleware, async (ctx) => {
    const {current_password} = validate(proof, ctx.request.body);
    await PayoutMethodModel.deleteById(ctx.params.id, ctx.state.user, proofOf(ctx, current_password));
    track('DELETE /payout-methods', ctx.state.user);
    ctx.status = 204;
});

module.exports = router;
