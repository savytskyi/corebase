const Router = require('koa-router');
const {attributesOf, found} = require('../../utils/http');
const {z, validate, id} = require('../../utils/validation');
const itemSchema = require('./schema');
const BookingItemModel = require('../../models/booking_items');
const {authRouteMiddleware} = require('../../controllers/users/auth');
const {objectToEmber} = require('../../models/ember');
const {track} = require('../../utils/analytics');

const router = new Router({prefix: '/booking-items'});
const TYPE = 'booking_item';

const createSchema = itemSchema.extend({booking_id: id});
// Clients send every attribute; null leaves a value as it is.
const updateSchema = z.object(Object.fromEntries(
    Object.entries(itemSchema.shape).map(([name, field]) => [name, field.nullish()])));

router.get('/', authRouteMiddleware, async (ctx) => {
    const {booking_id} = validate(z.object({booking_id: id}), ctx.query);
    const items = await BookingItemModel.getAll(ctx.state.user, booking_id);
    track('GET /booking-items', ctx.state.user);
    ctx.body = {status: 'success', data: items};
});

router.get('/:id', authRouteMiddleware, async (ctx) => {
    const item = found(await BookingItemModel.getById(ctx.params.id, ctx.state.user));
    track('GET /booking-items/:id', ctx.state.user);
    ctx.body = {status: 'success', data: item};
});

router.post('/', authRouteMiddleware, async (ctx) => {
    const item = await BookingItemModel.create(attributesOf(ctx, createSchema), ctx.state.user);
    track('POST /booking-items', ctx.state.user);
    ctx.status = 201;
    ctx.body = {status: 'success', data: objectToEmber(item, TYPE)};
});

async function update(ctx) {
    const item = found(await BookingItemModel.updateById(ctx.params.id, attributesOf(ctx, updateSchema), ctx.state.user));
    track('PUT /booking-items/:id', ctx.state.user);
    ctx.body = {status: 'success', data: objectToEmber(item, TYPE)};
}

router.put('/:id', authRouteMiddleware, update);
router.patch('/:id', authRouteMiddleware, update);

router.delete('/:id', authRouteMiddleware, async (ctx) => {
    await BookingItemModel.deleteById(ctx.params.id, ctx.state.user);
    track('DELETE /booking-items', ctx.state.user);
    ctx.status = 204;
});

module.exports = router;
