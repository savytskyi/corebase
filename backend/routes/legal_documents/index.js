const Router = require('koa-router');
const {attributesOf, found} = require('../../utils/http');
const {z, validate, id, text} = require('../../utils/validation');
const {NotFoundError} = require('../../utils/errors');
const {toId} = require('../../utils/authz');
const {authRouteMiddleware} = require('../../controllers/users/auth');
const LegalDocumentModel = require('../../models/legal_documents');
const {objectToEmber, arrayToEmber} = require('../../models/ember');
const {track} = require('../../utils/analytics');

const router = new Router({prefix: '/legal-documents'});
const TYPE = 'legal_document';

const updateSchema = z.object({terms_of_service: text(), privacy_policy: text(), about_business: text()}).partial();

// Public: visitors and the mobile sign-in screen show them.
router.get('/', async (ctx) => {
    const {business_id} = validate(z.object({business_id: id}), ctx.query);
    const documents = await LegalDocumentModel.getAll(business_id);
    track('GET /legal-documents', ctx.state.user);
    ctx.body = {data: arrayToEmber(documents, TYPE)};
});

router.get('/:id', authRouteMiddleware, async (ctx) => {
    const document = found(await LegalDocumentModel.getById(ctx.params.id));
    track('GET /legal-documents/:id', ctx.state.user);
    ctx.body = {data: objectToEmber(document, TYPE)};
});

async function update(ctx) {
    const document = found(await LegalDocumentModel.updateById(ctx.params.id, attributesOf(ctx, updateSchema), ctx.state.user));
    track('PUT /legal-documents', ctx.state.user);
    ctx.body = {status: 'success', data: objectToEmber(document, TYPE)};
}

router.put('/:id', authRouteMiddleware, update);
router.patch('/:id', authRouteMiddleware, update);

router.delete('/:id', authRouteMiddleware, async (ctx) => {
    await LegalDocumentModel.deleteById(ctx.params.id, ctx.state.user);
    track('DELETE /legal-documents', ctx.state.user);
    ctx.status = 204;
});

const PAGES = {'privacy-policy': 'privacy_policy', 'terms-of-service': 'terms_of_service'};

// The text itself, for linking to.
router.get('/:business_id/:document_type/:doc_id', async (ctx) => {
    const {business_id, document_type, doc_id} = ctx.params;
    const document = await LegalDocumentModel.getById(doc_id);
    if (!Object.hasOwn(PAGES, document_type) || !document || document.business_id !== toId(business_id)) {
        throw new NotFoundError();
    }
    track('GET /legal-documents/:business_id/:document_type/:doc_id', ctx.state.user);
    ctx.body = document[PAGES[document_type]];
});

module.exports = router;
