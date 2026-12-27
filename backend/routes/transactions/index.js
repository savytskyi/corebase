const Router = require('koa-router');
const {attributesOf, found} = require('../../utils/http');
const {z, validate, id, optionalId, paymentType} = require('../../utils/validation');
const {pageFields} = require('../../utils/pagination');
const TransactionsModel = require('../../models/transactions');
const {authRouteMiddleware} = require('../../controllers/users/auth');
const {objectToEmber} = require('../../models/ember');
const {track} = require('../../utils/analytics');

const router = new Router({prefix: '/transactions'});

// The amount is always that of the booking.
const createSchema = z.object({business_id: id, booking_id: id, user_id: optionalId, payment_method_type: paymentType});
const listSchema = z.object({business_id: id, ...pageFields});

router.get('/', authRouteMiddleware, async (ctx) => {
    const {business_id, ...page} = validate(listSchema, ctx.query);
    const transactions = await TransactionsModel.getAll(ctx.state.user, business_id, page);
    track('GET /transactions', ctx.state.user);
    ctx.body = transactions;
});

router.get('/:id', authRouteMiddleware, async (ctx) => {
    const transaction = found(await TransactionsModel.getById(ctx.params.id, ctx.state.user));
    track('GET /transactions/:id', ctx.state.user);
    ctx.body = transaction;
});

router.post('/', authRouteMiddleware, async (ctx) => {
    const transaction = await TransactionsModel.create(attributesOf(ctx, createSchema), ctx.state.user);
    track('POST /transactions/', ctx.state.user);
    ctx.status = 201;
    ctx.body = {status: 'success', data: objectToEmber(transaction, 'transaction')};
});

module.exports = router;
