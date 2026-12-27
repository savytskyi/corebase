const Router = require('koa-router');
const UserModel = require('../../models/users');
const {authRouteMiddleware, openRouteMiddleware} = require('../../controllers/users/auth');
const {deleteByToken} = require('../../models/device_tokens');
const {attributesOf, found} = require('../../utils/http');
const {validate} = require('../../utils/validation');
const {ValidationError, UnauthorizedError} = require('../../utils/errors');
const {track} = require('../../utils/analytics');
const {normalizePhoneNumber} = require('../../utils/phone_numbers');
const {normalizeEmail} = require('../../utils/validators');
const {verifyTurnstileRequest} = require('../../utils/turnstile');
const {consumeRateLimits} = require('../../utils/rate_limiter');
const {MEMBERS, requireRole} = require('../../utils/authz');
const {ownUser} = require('../../utils/visibility');
const {objectToEmber} = require('../../models/ember');
const {phoneRateLimits, limitAttempts, limitInvitations} = require('./limits');
const {bearerToken, proofOf} = require('./proof');
const schemas = require('./schemas');

const router = new Router({
    prefix: '/users'
});

// Signs the user in and answers with a new bearer token.
async function issueToken(ctx, user, event, extra = {}) {
    const token = await UserModel.createBearerToken(user.id);
    track(event, user);
    ctx.status = 200;
    ctx.body = {status: 'success', access_token: token, ...extra};
}

// The one answer to a wrong password or code and to an unknown account.
function accepted(user) {
    if (!user) throw new ValidationError('Incorrect credentials');
    return user;
}

// ---- Authentication ----

// New business owners only; customers, employees and managers are added elsewhere.
router.post('/signup', async (ctx) => {
    const account = attributesOf(ctx, schemas.signup);
    await limitAttempts(ctx, 'signup', account.email);
    const user = await UserModel.createBusinessOwner(account);
    track('POST /users/signup', ctx.state.user);
    ctx.body = {data: user};
});

router.post('/invite/signup', async (ctx) => {
    const {business_id, invite_code, ...account} = validate(schemas.inviteSignup, ctx.request.body);
    await limitAttempts(ctx, 'invite', account.email);
    const user = await UserModel.acceptInviteAndCreate(account, invite_code, business_id);
    await issueToken(ctx, user, 'POST /users/invite/signup');
});

router.post('/login', async (ctx) => {
    const {username, password} = validate(schemas.login, ctx.request.body);
    await limitAttempts(ctx, 'password', username);
    const user = accepted(await UserModel.loginWithPassword(username, password));
    await issueToken(ctx, user, 'POST /users/login');
});

router.post('/invite/login', async (ctx) => {
    const {business_id, invite_code, password, email} = validate(schemas.inviteLogin, ctx.request.body);
    await limitAttempts(ctx, 'password', email);
    const user = accepted(await UserModel.acceptInvite(email, password, invite_code, business_id));
    await issueToken(ctx, user, 'POST /users/invite/login');
});

// Creates the employees, managers and walk-in customers of a business.
router.post('/', authRouteMiddleware, async (ctx) => {
    await limitInvitations(ctx.state.user);
    const user = await UserModel.inviteUser(attributesOf(ctx, schemas.invite), ctx.state.user);
    track('POST /users', ctx.state.user);
    ctx.status = 201;
    ctx.body = {status: 'success', data: objectToEmber(user, 'user')};
});

// A signed-in person is about to be able to sign in with this number.
async function requireMayAddPhone(ctx, phoneNumber, currentPassword) {
    const {user} = ctx.state;
    if (user && user.phone_number !== phoneNumber) await UserModel.requireRecentSignIn(user, proofOf(ctx, currentPassword));
}

async function sendPhoneCode(ctx) {
    const {phone_number, current_password} = validate(schemas.phoneNumber, ctx.request.body);
    const phoneNumber = normalizePhoneNumber(phone_number);
    await requireMayAddPhone(ctx, phoneNumber, current_password);
    await verifyTurnstileRequest(ctx);
    await consumeRateLimits(phoneRateLimits(ctx, phoneNumber, 'send'));
    await UserModel.sendPhoneNumberVerification(phoneNumber);
    track('POST /users/phone-login', ctx.state.user);
    ctx.status = 200;
    ctx.body = {};
}

router.post('/phone-login', sendPhoneCode);
router.post('/phone-login-auth', authRouteMiddleware, sendPhoneCode);

async function verifyPhoneCode(ctx) {
    const {phone_number, verification_code, business_id, business_url_handle, request_new_token, current_password} =
        validate(schemas.phoneCode, ctx.request.body);
    const phoneNumber = normalizePhoneNumber(phone_number);
    await consumeRateLimits(phoneRateLimits(ctx, phoneNumber, 'check'));
    await requireMayAddPhone(ctx, phoneNumber, current_password);
    const user = await UserModel.loginWithPhoneNumber(phoneNumber, verification_code, business_id,
        business_url_handle, ctx.state.user);
    track('POST /users/phone-verification', ctx.state.user);
    if (request_new_token === true || request_new_token === 'true') {
        return issueToken(ctx, user, 'POST /users/phone-verification', {user});
    }
    ctx.status = 200;
    ctx.body = {status: 'success', user};
}

router.post('/phone-verification', verifyPhoneCode);
router.post('/phone-verification-auth', authRouteMiddleware, verifyPhoneCode);

// With a bearer token these two add the address to that account instead of signing in.
router.post('/email-login', openRouteMiddleware, async (ctx) => {
    const {email, business_id, business_url_handle, current_password} = validate(schemas.emailAddress, ctx.request.body);
    const {user} = ctx.state;
    if (user && normalizeEmail(email) !== normalizeEmail(user.email)) {
        await UserModel.requireRecentSignIn(user, proofOf(ctx, current_password));
    }
    await limitAttempts(ctx, 'email-send', email);
    await UserModel.loginWithEmailCode(email, business_id, business_url_handle, ctx.state.user);
    track('POST /users/email-login', ctx.state.user);
    ctx.status = 200;
    ctx.body = {};
});

router.post('/email-confirmation', openRouteMiddleware, async (ctx) => {
    const {email, one_time_password, business_id, business_url_handle, password} = validate(schemas.emailCode, ctx.request.body);
    await limitAttempts(ctx, 'email-code', email);
    // Before the code is used up: an unknown business is refused.
    const businessId = await UserModel.requestedBusinessId(business_id, business_url_handle);
    const user = accepted(ctx.state.user
        ? await UserModel.confirmOwnEmail(ctx.state.user, email, one_time_password)
        : await UserModel.confirmEmailCode(email, one_time_password, password));
    await UserModel.joinAsCustomer(user, businessId);
    if (ctx.state.user) {
        ctx.body = {status: 'success', user: ownUser(user)};
        return;
    }
    await issueToken(ctx, user, 'POST /users/email-confirmation', {user: ownUser(user)});
});

const SOCIAL_LOGINS = [
    ['facebook', UserModel.loginWithFacebook, 'facebook_access_token'],
    ['google', UserModel.loginWithGoogle, 'google_auth_headers'],
    ['apple', UserModel.loginWithApple, 'apple_id_token'],
];
for (const [provider, signIn, credential] of SOCIAL_LOGINS) {
    router.post(`/${provider}-login`, async (ctx) => {
        const body = validate(schemas[provider], ctx.request.body);
        await limitAttempts(ctx, 'social');
        const user = await signIn(body.user, body[credential], body.business_id);
        await issueToken(ctx, user, `POST /users/${provider}-login`, {user});
    });
}

router.post('/create-customer-object', authRouteMiddleware, async (ctx) => {
    const {business_id: businessId} = validate(schemas.customerObject, ctx.request.body);
    // Only for a business the caller belongs to.
    await requireRole(ctx.state.user, businessId, MEMBERS);
    const user = await UserModel.createStripeCustomer(ctx.state.user, businessId);
    track('POST /users/create-customer-object', ctx.state.user);
    ctx.status = 200;
    ctx.body = {status: 'success', data: ownUser(user)};
});

router.post('/logout', authRouteMiddleware, async (ctx) => {
    const {device_token} = validate(schemas.logout, ctx.request.body ?? {});
    const token = bearerToken(ctx);
    if (token) {
        await UserModel.removeBearerToken(token, ctx.state.user.id);
        if (device_token) await deleteByToken(device_token, ctx.state.user);
    }
    track('POST /users/logout', ctx.state.user);
    ctx.body = {status: 'success'};
});

// ---- CRUD ----

// `include=x` or `include[]=x&include[]=y`
function includeList(query) {
    const value = query.include !== undefined && !Array.isArray(query.include) ? query.include : query['include[]'];
    return value === undefined || value === null ? null : [].concat(value);
}

// user_filter[bookings][condition]=>&user_filter[bookings][value]=2
function userFilter(query) {
    const filter = {};
    for (const [key, value] of Object.entries(query)) {
        const [, name, part] = key.match(/^user_filter\[(\w+)\]\[(condition|value)\]$/) ?? [];
        if (name) filter[name] = {...filter[name], [part]: value};
    }
    return Object.keys(filter).length > 0 ? filter : null;
}

router.get('/', openRouteMiddleware, async (ctx) => {
    const {query} = ctx.request;
    // Anonymous booking pages may only ask for the employees of a business or venue.
    if (!ctx.state.user && (query.is_employee !== 'true' || (query.business_id === undefined && query.venue_id === undefined))) {
        throw new UnauthorizedError();
    }
    const {business_id, venue_id, service_id, search, ...page} = validate(schemas.list, query);
    if (query.id === 'me') {
        if (!ctx.state.user) throw new UnauthorizedError();
        ctx.body = await UserModel.getMe(ctx.state.user, business_id);
    } else {
        if (!business_id && !venue_id) throw new ValidationError('Business id is required');
        ctx.body = await UserModel.getAll(ctx.state.user, {
            businessId: business_id,
            venueId: venue_id,
            serviceId: service_id,
            roles: {is_owner: query.is_owner, is_admin: query.is_admin, is_manager: query.is_manager,
                is_employee: query.is_employee, is_customer: query.is_customer},
            filter: userFilter(query),
            search,
            page,
            include: includeList(query),
        });
    }
    track('GET /users', ctx.state.user);
});

router.get('/:id', openRouteMiddleware, async (ctx) => {
    const {business_id} = validate(schemas.businessReference, ctx.headers);
    if (!ctx.state.user && (ctx.params.id === 'me' || !business_id)) throw new UnauthorizedError();
    const user = found(await UserModel.getById(ctx.params.id, business_id, includeList(ctx.request.query), ctx.state.user));
    track('GET /users/:id', ctx.state.user);
    ctx.body = user;
});

async function update(ctx) {
    const {temp_business_id, current_password, ...changes} = attributesOf(ctx, schemas.profile);
    const links = validate(schemas.relationships, ctx.request.body.data.relationships);
    const {business_id} = validate(schemas.businessReference, ctx.request.body);
    // Clients send back an empty password for "unchanged".
    if (changes.password === null) delete changes.password;
    const user = await UserModel.updateById(ctx.params.id, changes, links, temp_business_id ?? business_id,
        ctx.state.user, proofOf(ctx, current_password));
    track('PUT /users/:id', ctx.state.user);
    ctx.body = {status: 'success', data: objectToEmber(user, 'user')};
}

router.put('/:id', authRouteMiddleware, update);
router.patch('/:id', authRouteMiddleware, update);

router.delete('/:id', authRouteMiddleware, async (ctx) => {
    const {business_id, current_password} = validate(schemas.removal,
        {...ctx.request.body, business_id: ctx.headers.business_id ?? ctx.request.body?.business_id});
    await UserModel.deleteById(ctx.params.id, ctx.state.user, business_id, proofOf(ctx, current_password));
    track('DELETE /users', ctx.state.user);
    ctx.status = 204;
});

module.exports = router;
