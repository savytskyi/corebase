const Router = require('koa-router');
const {attributesOf, found} = require('../../utils/http');
const {z, validate, id, string, text} = require('../../utils/validation');
const {authRouteMiddleware} = require('../../controllers/users/auth');
const NotificationsModel = require('../../models/notifications');
const {objectToEmber, arrayToEmber} = require('../../models/ember');
const {track} = require('../../utils/analytics');

const router = new Router({prefix: '/notifications'});
const TYPE = 'notification';

// The recipients arrive as a JSON array inside a string.
function parsed(value) {
    try {
        return typeof value === 'string' ? JSON.parse(value) : value;
    } catch {
        return value;
    }
}

const createSchema = z.object({
    business_id: id,
    user_ids: z.preprocess(parsed, z.array(id).min(1)),
    push_title: string(), push_message: string(),
    email_subject: string(), email_body: text(),
    sms_body: string().nullish(),
    is_push: z.boolean().nullish(), is_email: z.boolean().nullish(), is_sms: z.boolean().nullish(),
});

router.get('/', authRouteMiddleware, async (ctx) => {
    const {business_id} = validate(z.object({business_id: id}), ctx.query);
    const notifications = ctx.query.received === 'true'
        ? await NotificationsModel.getReceived(ctx.state.user, business_id)
        : await NotificationsModel.getCreated(ctx.state.user, business_id);
    track('GET /notifications', ctx.state.user);
    ctx.body = {data: arrayToEmber(notifications, TYPE), included: []};
});

router.post('/', authRouteMiddleware, async (ctx) => {
    const notification = await NotificationsModel.create(attributesOf(ctx, createSchema), ctx.state.user);
    track('POST /notifications', ctx.state.user);
    ctx.status = 201;
    ctx.body = {data: objectToEmber(notification, TYPE), included: []};
});

router.get('/:id', authRouteMiddleware, async (ctx) => {
    const notification = found(await NotificationsModel.getById(ctx.params.id, ctx.state.user));
    track('GET /notifications/:id', ctx.state.user);
    ctx.body = notification;
});

router.delete('/:id', authRouteMiddleware, async (ctx) => {
    await NotificationsModel.deleteById(ctx.params.id, ctx.state.user);
    track('DELETE /notifications', ctx.state.user);
    ctx.status = 204;
});

module.exports = router;
