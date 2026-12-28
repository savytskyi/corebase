const assert = require('assert');
const {spawnSync} = require('node:child_process');
const path = require('node:path');
const {checkConfig} = require('../utils/config_check');

const base = {NODE_ENV: 'production', PUBLIC_URL: 'https://booking.example.com', DATABASE_NAME: 'corebase'};

assert.deepStrictEqual(checkConfig(base), {errors: [], warnings: []});
assert.strictEqual(checkConfig({NODE_ENV: 'production'}).errors.length, 2);
for (const value of ['booking.example.com', 'https://user:secret@example.com', 'https://example.com/path',
    'https://example.com?', 'https://example.com#fragment', 'https://example.com:65536', 'https://a\nb.test',
    'https:example.com', 'https://example.com/../', '   ']) {
    for (const name of ['PUBLIC_URL', 'CORS_ORIGINS']) {
        if (name === 'CORS_ORIGINS' && !value.trim()) continue;
        const {errors} = checkConfig({...base, [name]: value});
        assert.strictEqual(errors.length, 1, `${name}=${value}`);
        assert.ok(!errors[0].includes('secret'));
    }
}
for (const value of ['http://localhost:4200/', 'https://[::1]:8443', 'https://booking.example.com']) {
    assert.deepStrictEqual(checkConfig({...base, PUBLIC_URL: value, CORS_ORIGINS: value}).errors, []);
}
const fallback = {...base, PUBLIC_URL: '', FULL_DOMAIN_FRONTEND: 'booking.example.com:8443'};
assert.deepStrictEqual(checkConfig(fallback).errors, []);
assert.strictEqual(checkConfig({...fallback, FULL_DOMAIN_FRONTEND: 'user:secret@example.com'}).errors.length, 1);
assert.strictEqual(checkConfig({...base, PORT: 'abc'}).errors.length, 1);
for (const [value, errors] of [['true', 0], ['false', 0], ['2', 0], ['', 0], ['yes', 1], ['10.0.0.1', 1]]) {
    assert.strictEqual(checkConfig({...base, TRUST_PROXY: value}).errors.length, errors, `TRUST_PROXY=${value}`);
}
for (const [value, errors] of [['https://app.example.com, http://10.0.0.1:81/', 0], ['', 0], ['*', 1], ['app.example.com', 1], ['https://ok.test,null', 1]]) {
    assert.strictEqual(checkConfig({...base, CORS_ORIGINS: value}).errors.length, errors, `CORS_ORIGINS=${value}`);
}
for (const [value, errors] of [['30', 0], ['0', 0], ['', 0], ['43200', 0], ['43201', 1], ['-5', 1], ['1.5', 1], ['1h', 1]]) {
    assert.strictEqual(checkConfig({...base, PAYMENT_HOLD_MINUTES: value}).errors.length, errors, `PAYMENT_HOLD_MINUTES=${value}`);
}
assert.strictEqual(checkConfig({...base, DATABASE_SSL_CA: '/nope.crt'}).errors.length, 1);

// A half-configured integration warns and never blocks startup.
const partial = checkConfig({...base, MAILGUN_API_KEY: 'x', TWILIO_ACCOUNT_SID: 'x'});
assert.deepStrictEqual(partial.errors, []);
assert.strictEqual(partial.warnings.length, 3);

// The web app needs one half of Turnstile, the server the other, and the mobile app both.
for (const [vars, count] of [[{TURNSTILE_SECRET_KEY: 'x', TURNSTILE_SITE_KEY: 'x'}, 0], [{TURNSTILE_SECRET_KEY: 'x'}, 1], [{TURNSTILE_SITE_KEY: 'x'}, 1]]) {
    assert.strictEqual(checkConfig({...base, ...vars}).warnings.length, count, JSON.stringify(vars));
}

// Production and development use different signing secrets. Configure the clients separately.
const {stripeReady} = require('../utils/stripe_config');
const secret = {STRIPE_SECRET: 'sk_test_local'};
const connected = {STRIPE_WEBHOOK_SECRET_CONNECTED_ACC: 'whsec_connected'};
const development = {NODE_ENV: 'development', STRIPE_WEBHOOK_SECRET: 'whsec_local'};
assert.strictEqual(stripeReady(base), false);
assert.strictEqual(stripeReady({...base, ...secret}), false);
assert.strictEqual(stripeReady({...base, ...connected}), false);
assert.strictEqual(stripeReady({...base, ...secret, ...connected}), true);
assert.strictEqual(stripeReady({...base, ...development, ...secret}), true);
assert.strictEqual(stripeReady({...development, ...secret, STRIPE_WEBHOOK_SECRET: '', ...connected}), false);
assert.match(checkConfig({...base, ...secret}).warnings[0], /STRIPE_WEBHOOK_SECRET_CONNECTED_ACC/);
assert.match(checkConfig({...base, ...connected}).warnings[0], /STRIPE_SECRET/);
assert.match(checkConfig({...base, ...secret, ...connected}).warnings[0], /STRIPE_PUBLISHABLE_KEY/);
assert.deepStrictEqual(checkConfig({...base, ...secret, ...connected, STRIPE_PUBLISHABLE_KEY: 'pk_test_local'}).warnings, []);

// Development build configuration consumes the same prefix as the API server.
const readWebConfig = require('../../frontend/config/environment');
const envPrefix = process.env.API_PREFIX;
try {
    for (const prefix of ['api/v1', '/api/v1', '/api/v1/']) {
        process.env.API_PREFIX = prefix;
        assert.strictEqual(readWebConfig('development').APP.api_prefix, 'api/v1');
    }
} finally {
    if (envPrefix === undefined) delete process.env.API_PREFIX;
    else process.env.API_PREFIX = envPrefix;
}

// Nothing is listening at this local test address. Production startup must refuse
// the bad application URL before it tries to connect for migrations.
const startup = spawnSync(process.execPath, [path.join(__dirname, '../migrate.js'), '--startup'], {
    env: {NODE_ENV: 'production', PUBLIC_URL: 'invalid', DATABASE_URL: 'postgres://test:test@127.0.0.1:1/test'},
    encoding: 'utf8', timeout: 5000,
});
assert.strictEqual(startup.status, 1);
assert.match(startup.stderr, /\[config\] error: PUBLIC_URL/);
assert.doesNotMatch(startup.stderr + startup.stdout, /Migration failed|\[knex\]/);

console.log('config check: ok');
