const crypto = require('crypto');
const Router = require('koa-router');
const {isEnabled} = require('../../utils/features');
const {UnavailableError} = require('../../utils/errors');

const router = new Router({prefix: '/security-check'});

const TURNSTILE = 'https://challenges.cloudflare.com';

// Tells the app in one message, {token} or {error}. In a browser nobody listens.
const script = (siteKey) => `
const tell = (message) => window.SecurityCheck?.postMessage(JSON.stringify(message));
const fail = (error) => { tell({error: String(error || 'unknown')}); return true; };
window.showCheck = () => turnstile.render('#check', {
    sitekey: ${JSON.stringify(siteKey).replace(/</g, '\\u003c')},
    callback: (token) => tell({token}),
    'error-callback': fail,
    'unsupported-callback': () => fail('unsupported'),
});`;

const page = (nonce, siteKey) => `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Security check</title>
<style nonce="${nonce}">
body { margin: 0; min-height: 100vh; display: flex; align-items: center; justify-content: center; }
</style>
</head>
<body>
<div id="check"></div>
<script nonce="${nonce}">${script(siteKey)}</script>
<script nonce="${nonce}" src="${TURNSTILE}/turnstile/v0/api.js?render=explicit&onload=showCheck" async></script>
</body>
</html>
`;

// The security check (Cloudflare Turnstile) for the mobile app, which can only show one in a web
// page. It gives out a token as the web app's own check does; utils/turnstile.js verifies both alike.
router.get('/', async (ctx) => {
    if (!isEnabled('security_check_page')) throw new UnavailableError('Security check is not configured');
    const nonce = crypto.randomBytes(16).toString('base64');
    ctx.set('Content-Security-Policy', [
        "default-src 'none'",
        `script-src 'nonce-${nonce}' 'strict-dynamic'`,
        `style-src 'nonce-${nonce}'`,
        `frame-src ${TURNSTILE}`,
        `connect-src ${TURNSTILE}`,
        "base-uri 'none'",
        "form-action 'none'",
        "frame-ancestors 'none'",
    ].join('; '));
    // Turnstile only works on the hostnames of its site key, so it may know this one.
    ctx.set('Referrer-Policy', 'strict-origin-when-cross-origin');
    ctx.set('Cache-Control', 'no-store');
    ctx.type = 'html';
    ctx.body = page(nonce, process.env.TURNSTILE_SITE_KEY.trim());
});

module.exports = router;
