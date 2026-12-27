const Router = require('koa-router');
const {attributesOf} = require('../../utils/http');
const {z, validate, id, integer, text} = require('../../utils/validation');
const {authRouteMiddleware} = require('../../controllers/users/auth');
const MessageModel = require('../../models/messages');
const {track} = require('../../utils/analytics');

const router = new Router({prefix: '/messages'});

const roomSchema = z.object({business_id: id, room_id: id});
// The old room query keeps its response shape. A page is explicitly requested.
const pageSchema = roomSchema.extend({
    page_size: integer(1, 100).default(50),
    after_id: integer().optional(),
    before_id: id.optional(),
}).refine(({after_id, before_id}) => after_id === undefined || before_id === undefined,
    {message: 'Use only one message cursor'});
const createSchema = roomSchema.extend({message_body: text().min(1)});

router.get('/', authRouteMiddleware, async (ctx) => {
    const paged = ['page_size', 'after_id', 'before_id'].some((key) => ctx.query[key] !== undefined);
    const {business_id, room_id, ...page} = validate(paged ? pageSchema : roomSchema, ctx.query);
    const messages = await MessageModel.getAll(ctx.state.user, business_id, room_id, paged ? page : null);
    track('GET /messages', ctx.state.user);
    ctx.body = messages;
});

router.post('/', authRouteMiddleware, async (ctx) => {
    const message = await MessageModel.create(attributesOf(ctx, createSchema), ctx.state.user);
    track('POST /messages', ctx.state.user);
    ctx.status = 201;
    ctx.body = message;
});

router.delete('/:id', authRouteMiddleware, async (ctx) => {
    await MessageModel.deleteById(ctx.params.id, ctx.state.user);
    track('DELETE /messages', ctx.state.user);
    ctx.status = 204;
});

module.exports = router;
