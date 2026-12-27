// Which other websites may read the answers of the API: the web app, where it has an address
// of its own, and what the operator adds in CORS_ORIGINS. Mobile apps and the script of the
// booking widget need no permission.
const {getEmberAddress} = require('./host_address');

// The origin of an address, or null for what is none.
function originOf(address) {
    try {
        const {origin} = new URL(address);
        return origin === 'null' ? null : origin;
    } catch {
        return null;
    }
}

const configuredOrigins = (value) => (value || '').split(',').map((entry) => entry.trim()).filter(Boolean);

function allowedOrigin(ctx) {
    const origin = ctx.get('Origin');
    if ([getEmberAddress(), ...configuredOrigins(process.env.CORS_ORIGINS)].some((address) => originOf(address) === origin)) return origin;
    // The development servers of the web app choose their own ports.
    const isLocal = process.env.NODE_ENV === 'development' && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
    return isLocal ? origin : null;
}

module.exports = {allowedOrigin, configuredOrigins, originOf};
