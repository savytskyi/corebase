// Turns a provider credential into a verified identity {subject, email, name}.
// Nothing the client says about who they are is used. Each provider fails closed
// until its application ids are configured.
const verifyAppleToken = require('verify-apple-id-token').default;
const {UnavailableError, ValidationError} = require('./errors');
const {logError} = require('./log');
const {configuredIds} = require('./features');

function list(name) {
    const values = configuredIds(name);
    if (values.length === 0) {
        console.log(`Social login is not configured (${name})`);
        throw new UnavailableError('This way to sign in is not configured on this server');
    }
    return values;
}

function required(token) {
    if (typeof token !== 'string' || token.length === 0) throw new ValidationError('Authentication failed');
    return token;
}

async function getJson(url) {
    const response = await fetch(url);
    const body = response.ok ? await response.json() : null;
    if (!body || body.error) throw new ValidationError('Authentication failed');
    return body;
}

const isTrue = (value) => value === true || value === 'true';

// The mobile app sends the Google sign-in headers; only the bearer token is read.
async function verifyGoogle(authHeaders) {
    const clientIds = list('GOOGLE_CLIENT_IDS');
    const header = authHeaders && (authHeaders.Authorization || authHeaders.authorization);
    const token = required(typeof header === 'string' ? header.replace(/^Bearer\s+/i, '') : null);
    const info = await getJson(`https://oauth2.googleapis.com/tokeninfo?access_token=${encodeURIComponent(token)}`);
    if (!clientIds.includes(info.aud) || !info.sub) throw new ValidationError('Authentication failed');
    return {subject: String(info.sub), email: info.email && isTrue(info.email_verified) ? info.email : null, name: info.name || null};
}

async function verifyFacebook(accessToken) {
    const [appId] = list('FACEBOOK_APP_ID');
    const [appSecret] = list('FACEBOOK_APP_SECRET');
    const token = encodeURIComponent(required(accessToken));
    const debug = await getJson(`https://graph.facebook.com/debug_token?input_token=${token}&access_token=${encodeURIComponent(`${appId}|${appSecret}`)}`);
    const data = debug.data || {};
    if (data.is_valid !== true || data.app_id !== appId || !data.user_id) throw new ValidationError('Authentication failed');
    const me = await getJson(`https://graph.facebook.com/me?fields=id,name,email&access_token=${token}`);
    if (String(me.id) !== String(data.user_id)) throw new ValidationError('Authentication failed');
    return {subject: String(me.id), email: me.email || null, name: me.name || null};
}

async function verifyApple(idToken) {
    // The accepted audiences come from configuration, never from the request.
    const clientId = list('APPLE_CLIENT_IDS');
    const claims = await verifyAppleToken({idToken: required(idToken), clientId}).catch((err) => {
        logError('Apple token refused', err);
        return null;
    });
    if (!claims || !claims.sub) throw new ValidationError('Authentication failed');
    return {subject: String(claims.sub), email: claims.email && isTrue(claims.email_verified) ? claims.email : null, name: null};
}

module.exports = {verifyGoogle, verifyFacebook, verifyApple};
