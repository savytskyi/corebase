// The security check (Cloudflare Turnstile) in front of SMS sign-in.
const {getClientIp} = require('./request_ip');
const {getEnvInt} = require('./rate_limiter');
const {UnavailableError, ValidationError} = require('./errors');

const VERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
const DEFAULT_TIMEOUT_MS = 5000;

function timeoutMs() {
    const configured = getEnvInt('TURNSTILE_TIMEOUT_MS', DEFAULT_TIMEOUT_MS);
    return configured > 0 ? configured : DEFAULT_TIMEOUT_MS;
}

const tokenOf = (body) => body?.turnstile_token || body?.turnstileToken || body?.['cf-turnstile-response'];

async function verifyTurnstileRequest(ctx) {
    const secret = process.env.TURNSTILE_SECRET_KEY;
    if (!secret) {
        if (process.env.NODE_ENV === 'development') return;
        throw new UnavailableError('Security check is not configured');
    }
    const token = tokenOf(ctx.request.body);
    if (!token) throw new ValidationError('Please complete the security check');

    const body = new URLSearchParams({secret, response: token, remoteip: getClientIp(ctx)});
    let result = null;
    try {
        const response = await fetch(VERIFY_URL, {method: 'POST', body, signal: AbortSignal.timeout(timeoutMs())});
        if (response.ok) result = await response.json();
    } catch {
        // Not reachable, too slow or not JSON: refused below.
    }
    if (!result) throw new UnavailableError('Security check failed. Please try again.');
    if (result.success !== true) throw new ValidationError('Security check failed. Please try again.');
}

module.exports = {verifyTurnstileRequest};
