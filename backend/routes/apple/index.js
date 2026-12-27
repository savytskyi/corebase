const Router = require('koa-router');
const {z, validate, filled, text} = require('../../utils/validation');
const {UnavailableError} = require('../../utils/errors');
const {track} = require('../../utils/analytics');
const BusinessesModel = require('../../models/businesses');

const router = new Router({prefix: '/apple'});

// `state` carries the business id, whose app may have its own package name.
const callbackSchema = z.object({code: filled(4096), id_token: filled(8192), state: text().nullish()});

// Sign in with Apple on Android posts here; we redirect back into the app that started it.
router.post('/', async (ctx) => {
    const {state, code, id_token} = validate(callbackSchema, ctx.request.body);
    const business = await BusinessesModel.getByIdMainData(state);
    const packageName = business?.android_package_name || process.env.ANDROID_PACKAGE_NAME;
    if (!packageName) throw new UnavailableError('Sign in with Apple is not configured for Android');

    const query = new URLSearchParams({code, id_token}).toString();
    track('Apple Login');
    ctx.redirect(`intent://callback?${query}#Intent;package=${packageName};scheme=signinwithapple;end`);
});

module.exports = router;
