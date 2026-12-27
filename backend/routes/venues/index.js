const Router = require('koa-router');
const moment = require('moment-timezone');
const {attributesOf, found} = require('../../utils/http');
const {z, validate, id, integer, decimal, string, filled, weekHours, relationships} = require('../../utils/validation');
const {UnauthorizedError} = require('../../utils/errors');
const {authRouteMiddleware, openRouteMiddleware} = require('../../controllers/users/auth');
const VenueModel = require('../../models/venues');
const {objectToEmber, arrayToEmber} = require('../../models/ember');
const {track} = require('../../utils/analytics');

const router = new Router({prefix: '/venues'});
const TYPE = 'venue';

const optional = string().nullish();
const createSchema = z.object({
    business_id: id,
    display_name: filled(),
    country: string(), city: string(), zip: string(), address1: string(),
    legal_name: optional, state: optional, address2: optional, image_url: optional, phone_number: optional, email: optional,
    instagram_url: optional, facebook_url: optional, linkedin_url: optional, tiktok_url: optional, snapchat_url: optional,
    latitude: decimal(-90, 90).nullish(),
    longitude: decimal(-180, 180).nullish(),
    // Bookings at a venue in an unknown time zone would silently be read as UTC.
    timezone_name: string().refine((name) => name === '' || moment.tz.zone(name), 'is not a known time zone').nullish(),
    timezone_offset: integer(-1440, 1440).nullish(),
    is_online: z.boolean().nullish(),
    ...weekHours,
});
const updateSchema = createSchema.omit({business_id: true}).partial();

router.get('/', openRouteMiddleware, async (ctx) => {
    const {business_id} = validate(z.object({business_id: id.optional()}), ctx.query);
    if (!ctx.state.user && !business_id) throw new UnauthorizedError();
    const venues = await VenueModel.getAll(ctx.state.user, business_id);
    track('GET /venues', ctx.state.user);
    ctx.body = {data: arrayToEmber(venues, TYPE)};
});

router.get('/:id', openRouteMiddleware, async (ctx) => {
    const venue = found(await VenueModel.getById(ctx.params.id, ctx.state.user, ctx.query['include[]']));
    track('GET /venues/:id', ctx.state.user);
    ctx.body = venue;
});

router.post('/', authRouteMiddleware, async (ctx) => {
    const venue = await VenueModel.create(attributesOf(ctx, createSchema), ctx.state.user);
    track('POST /venues/', ctx.state.user);
    ctx.status = 201;
    ctx.body = {status: 'success', data: objectToEmber(venue, TYPE)};
});

async function update(ctx) {
    const changes = attributesOf(ctx, updateSchema);
    const links = validate(relationships, ctx.request.body.data.relationships);
    const venue = found(await VenueModel.updateById(ctx.params.id, changes, links, ctx.state.user));
    track('PUT /venues/', ctx.state.user);
    ctx.body = {status: 'success', data: objectToEmber(venue, TYPE)};
}

router.put('/:id', authRouteMiddleware, update);
router.patch('/:id', authRouteMiddleware, update);

router.delete('/:id', authRouteMiddleware, async (ctx) => {
    found(await VenueModel.deleteById(ctx.params.id, ctx.state.user));
    track('DELETE /venues/', ctx.state.user);
    ctx.status = 204;
});

module.exports = router;
