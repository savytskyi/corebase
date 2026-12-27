const Router = require('koa-router');
const {attributesOf} = require('../../utils/http');
const {z, id, filled} = require('../../utils/validation');
const {authRouteMiddleware} = require('../../controllers/users/auth');
const DeviceTokenModel = require('../../models/device_tokens');
const {objectToEmber} = require('../../models/ember');
const {track} = require('../../utils/analytics');

const router = new Router({prefix: '/device-tokens'});

const createSchema = z.object({token: filled(), platform: z.enum(['ios', 'android', 'web']), business_id: id});

router.post('/', authRouteMiddleware, async (ctx) => {
    const device = await DeviceTokenModel.create(attributesOf(ctx, createSchema), ctx.state.user);
    track('POST /device-tokens', ctx.state.user);
    ctx.status = 201;
    ctx.body = {status: 'success', data: objectToEmber(device, 'device-token')};
});

router.delete('/:id', authRouteMiddleware, async (ctx) => {
    await DeviceTokenModel.deleteById(ctx.params.id, ctx.state.user);
    track('GET /device-tokens/:id', ctx.state.user);
    ctx.status = 204;
});

module.exports = router;
