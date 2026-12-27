const Router = require('koa-router');
const {attributesOf} = require('../../utils/http');
const {z, validate, id, string} = require('../../utils/validation');
const {authRouteMiddleware} = require('../../controllers/users/auth');
const MessageRoomModel = require('../../models/message_rooms');
const {track} = require('../../utils/analytics');

const router = new Router({prefix: '/message-rooms'});

const createSchema = z.object({business_id: id, title: string().nullish(), description: string().nullish()});
// The first person named is the one to talk to.
const recipientSchema = z.object({users: z.object({data: z.array(z.object({id})).min(1)})});

router.get('/', authRouteMiddleware, async (ctx) => {
    const {business_id} = validate(z.object({business_id: id}), ctx.query);
    const rooms = await MessageRoomModel.getAll(ctx.state.user, business_id);
    track('GET /message-rooms', ctx.state.user);
    ctx.body = rooms;
});

router.get('/:id', authRouteMiddleware, async (ctx) => {
    const room = await MessageRoomModel.getById(ctx.params.id, ctx.state.user);
    track('GET /message-rooms/:id', ctx.state.user);
    ctx.body = room;
});

router.post('/', authRouteMiddleware, async (ctx) => {
    const attributes = attributesOf(ctx, createSchema);
    const {users} = validate(recipientSchema, ctx.request.body.data.relationships ?? {});
    const room = await MessageRoomModel.create(attributes, users.data[0].id, ctx.state.user);
    track('POST /message-rooms', ctx.state.user);
    ctx.status = 201;
    ctx.body = room;
});

router.delete('/:id', authRouteMiddleware, async (ctx) => {
    await MessageRoomModel.deleteById(ctx.params.id, ctx.state.user);
    track('DELETE /message-rooms', ctx.state.user);
    ctx.status = 204;
});

module.exports = router;
