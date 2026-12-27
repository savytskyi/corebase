const Router = require('koa-router');
const {attributesOf, found} = require('../../utils/http');
const {z, validate, id, text, filled} = require('../../utils/validation');
const {authRouteMiddleware} = require('../../controllers/users/auth');
const FaqModel = require('../../models/faqs');
const {objectToEmber, arrayToEmber} = require('../../models/ember');
const {track} = require('../../utils/analytics');

const router = new Router({prefix: '/faqs'});
const TYPE = 'faq';

const createSchema = z.object({business_id: id, question: filled(), answer: text()});
const updateSchema = createSchema.omit({business_id: true}).partial();

router.get('/', authRouteMiddleware, async (ctx) => {
    const {business_id} = validate(z.object({business_id: id}), ctx.query);
    const faqs = await FaqModel.getAll(ctx.state.user, business_id);
    track('GET /faqs', ctx.state.user);
    ctx.body = {data: arrayToEmber(faqs, TYPE)};
});

router.get('/:id', authRouteMiddleware, async (ctx) => {
    const faq = found(await FaqModel.getById(ctx.params.id, ctx.state.user));
    track('GET /faqs/:id', ctx.state.user);
    ctx.body = {data: objectToEmber(faq, TYPE)};
});

router.post('/', authRouteMiddleware, async (ctx) => {
    const faq = await FaqModel.create(attributesOf(ctx, createSchema), ctx.state.user);
    track('POST /faqs', ctx.state.user);
    ctx.status = 201;
    ctx.body = {status: 'success', data: objectToEmber(faq, TYPE)};
});

async function update(ctx) {
    const faq = found(await FaqModel.updateById(ctx.params.id, attributesOf(ctx, updateSchema), ctx.state.user));
    track('PUT /faqs', ctx.state.user);
    ctx.body = {status: 'success', data: objectToEmber(faq, TYPE)};
}

router.put('/:id', authRouteMiddleware, update);
router.patch('/:id', authRouteMiddleware, update);

router.delete('/:id', authRouteMiddleware, async (ctx) => {
    await FaqModel.deleteById(ctx.params.id, ctx.state.user);
    track('DELETE /faqs', ctx.state.user);
    ctx.status = 204;
});

module.exports = router;
