const Router = require('koa-router');
const {attributesOf, found} = require('../../utils/http');
const {z, validate, id, optionalId, integer, string} = require('../../utils/validation');
const {UnauthorizedError} = require('../../utils/errors');
const {authRouteMiddleware, openRouteMiddleware} = require('../../controllers/users/auth');
const ReviewModel = require('../../models/reviews');
const {objectToEmber} = require('../../models/ember');
const {track} = require('../../utils/analytics');

const router = new Router({prefix: '/reviews'});
const TYPE = 'review';

const updateSchema = z.object({comments: string().nullish(), rating: integer(1, 5).optional()});
const createSchema = updateSchema.extend({business_id: id, venue_id: optionalId, service_id: id, booking_id: id, employee_id: id,
    customer_id: optionalId});
const listSchema = z.object({business_id: id, venue_id: id, service_id: id, employee_id: id, customer_id: id}).partial();

router.get('/', openRouteMiddleware, async (ctx) => {
    const filter = validate(listSchema, ctx.query);
    // Visitors must name a business, or both an employee and a service.
    if (!ctx.state.user && !filter.business_id && !(filter.employee_id && filter.service_id)) throw new UnauthorizedError();
    const reviews = await ReviewModel.getAll(filter, ctx.state.user);
    track('GET /reviews', ctx.state.user);
    ctx.body = reviews;
});

router.get('/:id', authRouteMiddleware, async (ctx) => {
    const review = found(await ReviewModel.getById(ctx.params.id, ctx.state.user));
    track('GET /reviews/:id', ctx.state.user);
    ctx.body = review;
});

router.post('/', authRouteMiddleware, async (ctx) => {
    const review = await ReviewModel.create(attributesOf(ctx, createSchema), ctx.state.user);
    track('POST /reviews', ctx.state.user);
    ctx.status = 201;
    ctx.body = {status: 'success', data: objectToEmber(review, TYPE)};
});

async function update(ctx) {
    const review = await ReviewModel.updateById(ctx.params.id, attributesOf(ctx, updateSchema), ctx.state.user);
    track('PUT /reviews', ctx.state.user);
    ctx.body = {status: 'success', data: objectToEmber(review, TYPE)};
}

router.put('/:id', authRouteMiddleware, update);
router.patch('/:id', authRouteMiddleware, update);

router.delete('/:id', authRouteMiddleware, async (ctx) => {
    await ReviewModel.deleteById(ctx.params.id, ctx.state.user);
    track('DELETE /reviews', ctx.state.user);
    ctx.status = 204;
});

module.exports = router;
