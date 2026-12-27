const Router = require('koa-router');
const {attributesOf, found} = require('../../utils/http');
const {z, validate, string, text, filled} = require('../../utils/validation');
const {UnauthorizedError} = require('../../utils/errors');
const BusinessesModel = require('../../models/businesses');
const {authRouteMiddleware, openRouteMiddleware} = require('../../controllers/users/auth');
const {cardsAvailable} = require('../../utils/card_payments');
const {objectToEmber} = require('../../models/ember');
const {track} = require('../../utils/analytics');
const {proofOf} = require('../users/proof');

const router = new Router({prefix: '/businesses'});
const TYPE = 'business';

const optional = string().nullish();
// What an owner or admin may set. Ownership and Stripe state are managed by the server.
const editable = z.object({
    display_name: filled(),
    industry: string(),
    registration_type: z.enum(['company', 'individual', 'non_profit']),
    company_legal_name: string(), country: string(), city: string(), zip: string(), address1: string(),
    state: optional, address2: optional, website: optional, phone_number: optional, email: optional, image_url: optional,
    instagram_url: optional, facebook_url: optional, linkedin_url: optional, tiktok_url: optional, snapchat_url: optional,
    business_description: text().nullish(),
    currency_code: z.string().regex(/^([a-z]{3})?$/i, 'must be a three-letter code').nullish(),
    currency_symbol: optional,
    is_cash_payments_available: z.boolean().nullish(),
    mobile_app_color_1: optional, mobile_app_color_2: optional, mobile_app_color_3: optional, mobile_app_color_4: optional,
    apple_merchant_id: optional, google_merchant_id: optional,
    // Written into the Android redirect URL of Sign in with Apple.
    android_package_name: string().regex(/^([a-z]\w*(\.[a-z]\w*)+)?$/i, 'is not valid').nullish(),
});
// The signup form lets the industry be left empty.
const createSchema = editable.extend({industry: optional});
const updateSchema = editable.partial().extend({url_handle: optional});
const accountSchema = z.object({
    country_code: z.string().regex(/^[a-z]{2}$/i, 'must be a two-letter code').nullish(),
    current_password: string(1000).nullish(),
});

router.get('/', openRouteMiddleware, async (ctx) => {
    const {url_handle} = validate(z.object({url_handle: string().optional()}), ctx.query);
    if (!ctx.state.user && url_handle === undefined) throw new UnauthorizedError();
    const businesses = await BusinessesModel.getAll(url_handle, ctx.state.user);
    track('GET /businesses', ctx.state.user);
    ctx.body = businesses;
});

router.get('/:id/main-details', async (ctx) => {
    const business = found(await BusinessesModel.getByIdMainData(ctx.params.id));
    track('GET /businesses/:id/main-details', ctx.state.user);
    ctx.body = {data: objectToEmber(business, TYPE)};
});

router.get('/:id', authRouteMiddleware, async (ctx) => {
    const business = found(await BusinessesModel.getById(ctx.params.id, ctx.state.user, ctx.query['include[]']));
    track('GET /businesses/:id', ctx.state.user);
    ctx.body = business;
});

router.post('/', authRouteMiddleware, async (ctx) => {
    const business = await BusinessesModel.create(attributesOf(ctx, createSchema), ctx.state.user);
    track('POST /businesses', ctx.state.user);
    ctx.status = 201;
    ctx.body = {data: objectToEmber({...business, is_card_payments_available: cardsAvailable(business)}, TYPE)};
});

async function update(ctx) {
    const business = await BusinessesModel.updateById(ctx.params.id, attributesOf(ctx, updateSchema), ctx.state.user);
    track('PUT /businesses', ctx.state.user);
    ctx.body = {data: objectToEmber({...business, is_card_payments_available: cardsAvailable(business)}, TYPE)};
}

router.put('/:id', authRouteMiddleware, update);
router.patch('/:id', authRouteMiddleware, update);

router.post('/:id/stripe-account', authRouteMiddleware, async (ctx) => {
    const {country_code, current_password} = validate(accountSchema, ctx.request.body);
    const accountLink = await BusinessesModel.createStripeAccount(ctx.params.id, country_code, ctx.state.user,
        proofOf(ctx, current_password));
    track('GET /businesses/:id/stripe-account', ctx.state.user);
    ctx.body = accountLink;
});

router.post('/:id/stripe-create-setup-intent', authRouteMiddleware, async (ctx) => {
    const setupIntent = await BusinessesModel.createSetupIntent(ctx.params.id, ctx.state.user);
    track('GET /businesses/:id/stripe-create-setup-intent', ctx.state.user);
    ctx.body = setupIntent;
});

router.get('/:id/script.js', async (ctx) => {
    const {id: handle} = validate(z.object({id: string()}), ctx.params);
    const script = await BusinessesModel.generateEmbeddedScript(handle, ctx.query.widget_id);
    track('GET /businesses/:id/script.js');
    ctx.set('Content-Type', 'application/javascript');
    ctx.body = script;
});

router.get('/corebase/version', async (ctx) => {
    ctx.body = process.env.APP_REVISION || require('../../package.json').version;
});

module.exports = router;
