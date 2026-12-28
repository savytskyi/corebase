// Startup configuration check. Missing required settings stop the server;
// a half-configured optional integration only warns, and that feature stays unavailable.
const fs = require('fs');
const {hasStripeCredentials, stripeReady, webhookSecretName} = require('./stripe_config');
const {proxyCount} = require('./request_ip');
const {configuredOrigins} = require('./cors');
const {holdMinutes, MAX_MINUTES} = require('./payment_hold');

const INTEGRATIONS = [
    {name: 'Email (Mailgun)', vars: ['MAILGUN_API_KEY', 'MAIL_DOMAIN']},
    {name: 'SMS (Twilio Verify)', vars: ['TWILIO_ACCOUNT_SID', 'TWILIO_AUTH_TOKEN', 'TWILIO_SERVICE_SID']},
    {name: 'Facebook sign-in', vars: ['FACEBOOK_APP_ID', 'FACEBOOK_APP_SECRET']},
];

// Links are appended to the original string. URL parsing alone would silently
// accept credentials, normalize paths and discard control characters.
function isWebOrigin(value) {
    return /^https?:\/\/[^/\\@?#\s]+\/?$/i.test(value) && URL.canParse(value);
}

function checkConfig(env = process.env) {
    const errors = [];
    const warnings = [];
    const production = env.NODE_ENV === 'production';
    const set = (name) => Boolean(env[name] && env[name].trim());

    if (env.PUBLIC_URL) {
        if (!isWebOrigin(env.PUBLIC_URL)) {
            errors.push('PUBLIC_URL must be an HTTP or HTTPS origin such as https://booking.example.com');
        }
    } else if (env.FULL_DOMAIN_FRONTEND) {
        if (!isWebOrigin(`https://${env.FULL_DOMAIN_FRONTEND}`)) {
            errors.push('FULL_DOMAIN_FRONTEND must be a host name with an optional port');
        }
    } else if (production) {
        errors.push('PUBLIC_URL is required: it is used in emailed links and the booking widget');
    }

    if (!set('DATABASE_URL') && !set('DATABASE_NAME') && !set('PGDATABASE')) {
        errors.push('Set DATABASE_NAME (with DATABASE_HOST, DATABASE_USER, DATABASE_PASSWORD) or DATABASE_URL');
    }

    for (const name of ['PORT', 'DATABASE_PORT', 'REDIS_PORT']) {
        if (set(name) && !/^\d+$/.test(env[name].trim())) errors.push(`${name} must be a number`);
    }

    if (proxyCount(env.TRUST_PROXY) === null) {
        errors.push('TRUST_PROXY must be true, false or the number of reverse proxies in front of the server');
    }
    if (configuredOrigins(env.CORS_ORIGINS).some((address) => !isWebOrigin(address))) {
        errors.push('CORS_ORIGINS must list HTTP or HTTPS origins such as https://app.example.com, separated by commas');
    }
    if (holdMinutes(env.PAYMENT_HOLD_MINUTES ?? '') === null) {
        errors.push(`PAYMENT_HOLD_MINUTES must be a whole number from 0 (never) to ${MAX_MINUTES}`);
    }
    if (set('DATABASE_SSL_CA') && !fs.existsSync(env.DATABASE_SSL_CA)) {
        errors.push('DATABASE_SSL_CA points to a missing file');
    }

    for (const integration of INTEGRATIONS) {
        const missing = integration.vars.filter((name) => !set(name));
        if (missing.length > 0 && missing.length < integration.vars.length) {
            warnings.push(`${integration.name} is incomplete; missing ${missing.join(', ')}`);
        }
    }
    if (!stripeReady(env) && (hasStripeCredentials(env) || set(webhookSecretName(env)))) {
        const missing = hasStripeCredentials(env) ? webhookSecretName(env) : 'STRIPE_SECRET';
        warnings.push(`Card payments (Stripe) are incomplete. Set ${missing} to enable new card work`);
    }
    if (stripeReady(env) && !set('STRIPE_PUBLISHABLE_KEY')) {
        warnings.push('Set STRIPE_PUBLISHABLE_KEY in the web and mobile builds for customer card checkout');
    }
    if (set('TWILIO_ACCOUNT_SID') && production && !set('TURNSTILE_SECRET_KEY')) {
        warnings.push('SMS needs TURNSTILE_SECRET_KEY in production; SMS requests will be refused');
    }
    if (set('TURNSTILE_SECRET_KEY') !== set('TURNSTILE_SITE_KEY')) {
        warnings.push(set('TURNSTILE_SITE_KEY') ? 'TURNSTILE_SITE_KEY needs TURNSTILE_SECRET_KEY'
            : 'The mobile app needs TURNSTILE_SITE_KEY for its security check; it will not offer SMS sign-in');
    }
    for (const name of ['FIREBASE_SERVICE_ACCOUNT_PATH', 'FIREBASE_SERVICE_ACCOUNT_DIR']) {
        if (set(name) && !fs.existsSync(env[name])) warnings.push(`${name} points to a missing path; push will not work`);
    }
    return {errors, warnings};
}

function assertConfig({warn = true} = {}) {
    const {errors, warnings} = checkConfig();
    if (warn) warnings.forEach((message) => console.warn(`[config] warning: ${message}`));
    if (errors.length > 0) {
        errors.forEach((message) => console.error(`[config] error: ${message}`));
        process.exit(1);
    }
}

module.exports = {checkConfig, assertConfig};
