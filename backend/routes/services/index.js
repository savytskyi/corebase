const Router = require('koa-router');
const {attributesOf, found} = require('../../utils/http');
const {z, validate, id, integer, string, text, filled, relationships} = require('../../utils/validation');
const {UnauthorizedError, ValidationError} = require('../../utils/errors');
const {authRouteMiddleware, openRouteMiddleware} = require('../../controllers/users/auth');
const ServiceModel = require('../../models/services');
const {objectToEmber} = require('../../models/ember');
const {track} = require('../../utils/analytics');

const router = new Router({prefix: '/services'});
const TYPE = 'service';

const createSchema = z.object({
    business_id: id,
    display_name: filled(),
    description: text(),
    price_in_cents: integer().nullish(),
    duration_in_minutes: integer(1, 24 * 60).nullish(),
    image_url: string().nullish(),
});
const updateSchema = createSchema.omit({business_id: true}).partial();
const listSchema = z.object({business_id: id.optional(), venue_id: id.optional()});

router.get('/', openRouteMiddleware, async (ctx) => {
    const {business_id, venue_id} = validate(listSchema, ctx.query);
    if (!business_id) throw ctx.state.user ? new ValidationError('Business id is required') : new UnauthorizedError();
    const services = await ServiceModel.getAll(ctx.state.user, business_id, venue_id, ctx.query['include[]']);
    track('GET /services', ctx.state.user);
    ctx.body = services;
});

router.get('/:id', openRouteMiddleware, async (ctx) => {
    const service = found(await ServiceModel.getById(ctx.params.id, ctx.state.user, ctx.query['include[]']));
    track('GET /services/:id', ctx.state.user);
    ctx.body = service;
});

router.post('/', authRouteMiddleware, async (ctx) => {
    const service = await ServiceModel.create(attributesOf(ctx, createSchema), ctx.state.user);
    track('POST /services', ctx.state.user);
    ctx.status = 201;
    ctx.body = {data: objectToEmber(service, TYPE)};
});

async function update(ctx) {
    const changes = attributesOf(ctx, updateSchema);
    const links = validate(relationships, ctx.request.body.data.relationships);
    const service = found(await ServiceModel.updateById(ctx.params.id, changes, links, ctx.state.user));
    track('PUT /services', ctx.state.user);
    ctx.body = {status: 'success', data: objectToEmber(service, TYPE)};
}

router.put('/:id', authRouteMiddleware, update);
router.patch('/:id', authRouteMiddleware, update);

router.delete('/:id', authRouteMiddleware, async (ctx) => {
    found(await ServiceModel.deleteById(ctx.params.id, ctx.state.user));
    track('DELETE /services', ctx.state.user);
    ctx.status = 204;
});

module.exports = router;
