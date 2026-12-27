const Router = require('koa-router');
const {attributesOf, found} = require('../../utils/http');
const {z, validate, id, optionalId, string} = require('../../utils/validation');
const {UnauthorizedError, ValidationError} = require('../../utils/errors');
const {authRouteMiddleware, openRouteMiddleware} = require('../../controllers/users/auth');
const {receiveFiles, uploadFile} = require('../../utils/uploader');
const ImageModel = require('../../models/images');
const {objectToEmber, arrayToEmber} = require('../../models/ember');
const {track} = require('../../utils/analytics');

const router = new Router({prefix: '/images'});
const TYPE = 'image';

const createSchema = z.object({
    image_url: string().regex(/^https?:\/\//i, 'must be a web address'),
    business_id: optionalId, venue_id: optionalId, service_id: optionalId, user_id: optionalId, review_id: optionalId,
});
const listSchema = z.object({business_id: id, venue_id: id, service_id: id, user_id: id, review_id: id}).partial();

router.post('/upload', authRouteMiddleware, receiveFiles, async (ctx) => {
    const file = ctx.request.files?.file;
    if (!file) throw new ValidationError('No images found');
    if (Array.isArray(file)) throw new ValidationError('Please upload one image at a time');
    const {Location: url} = await uploadFile(file);
    if (!url) throw new Error('The storage service returned no address');
    track('POST /images/upload', ctx.state.user);
    ctx.body = {status: 'success', url};
});

router.get('/', openRouteMiddleware, async (ctx) => {
    const filter = validate(listSchema, ctx.query);
    // Visitors must name a business, or both a person and a service.
    if (!ctx.state.user && !filter.business_id && !(filter.user_id && filter.service_id)) throw new UnauthorizedError();
    const images = await ImageModel.getAll(filter, ctx.state.user);
    track('GET /images', ctx.state.user);
    ctx.body = {status: 'success', data: arrayToEmber(images, TYPE)};
});

router.get('/:id', authRouteMiddleware, async (ctx) => {
    const image = found(await ImageModel.getById(ctx.params.id, ctx.state.user));
    track('GET /images/:id', ctx.state.user);
    ctx.body = {status: 'success', data: objectToEmber(image, TYPE)};
});

router.post('/', authRouteMiddleware, async (ctx) => {
    const image = await ImageModel.create(attributesOf(ctx, createSchema), ctx.state.user);
    track('POST /images', ctx.state.user);
    ctx.status = 201;
    ctx.body = {status: 'success', data: objectToEmber(image, TYPE)};
});

router.delete('/:id', authRouteMiddleware, async (ctx) => {
    await ImageModel.deleteById(ctx.params.id, ctx.state.user);
    track('DELETE /images', ctx.state.user);
    ctx.status = 204;
});

module.exports = router;
