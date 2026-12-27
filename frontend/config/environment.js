'use strict';

const fs = require('fs');
const path = require('path');

// Read `KEY=value` lines from ./.env (optional). Real environment variables win.
function readDotEnv() {
  const file = path.join(__dirname, '..', '.env');
  if (!fs.existsSync(file)) {
    return {};
  }
  return fs
    .readFileSync(file, 'utf8')
    .split(/\r?\n/)
    .reduce((values, line) => {
      const match = line.match(
        /^\s*(?:export\s+)?([A-Z0-9_]+)\s*=\s*(.*?)\s*$/,
      );
      if (match) {
        values[match[1]] = match[2].replace(/^(['"])(.*)\1$/, '$2');
      }
      return values;
    }, {});
}

module.exports = function (environment) {
  // Tests never pick up local configuration, so they cannot reach external services.
  // Only backend/tests/integration/run.js names an API, which runs just for them.
  const vars =
    environment === 'test'
      ? { API_HOST: process.env.INTEGRATION_API }
      : { ...readDotEnv(), ...process.env };
  const get = (name, fallback = '') => vars[name] || fallback;

  // Everything here ends up in the public bundle: refuse obvious mistakes early.
  for (const name of ['API_HOST', 'FRONTEND_HOST']) {
    if (get(name) && !/^https?:\/\/[^/\s]+/.test(get(name))) {
      throw new Error(`${name} must start with http:// or https://`);
    }
  }
  if (/^(sk|rk|whsec)_/.test(get('STRIPE_PUBLISHABLE_KEY'))) {
    throw new Error(
      'STRIPE_PUBLISHABLE_KEY holds a secret key; use the pk_ key',
    );
  }

  let firebaseConfig = null;
  if (get('FIREBASE_CONFIG')) {
    try {
      firebaseConfig = JSON.parse(get('FIREBASE_CONFIG'));
    } catch (e) {
      throw new Error('FIREBASE_CONFIG must be a JSON object: ' + e.message);
    }
  }

  let ENV = {
    modulePrefix: 'frontend',
    environment,
    rootURL: '/',
    locationType: 'history',

    // Error reporting is off unless ROLLBAR_ACCESS_TOKEN is set.
    rollbar: {
      accessToken: get('ROLLBAR_ACCESS_TOKEN'),
      enabled: Boolean(get('ROLLBAR_ACCESS_TOKEN')),
      captureUncaught: true,
      captureUnhandledRejections: true,
    },
    'ember-simple-auth': {
      // this is in ./ember-cli-build.js
      useSessionSetupMethod: true,
    },
    EmberENV: {
      EXTEND_PROTOTYPES: {
        // Prevent Ember Data from overriding Date.parse.
        Date: false,
      },
    },

    APP: {
      // Here you can pass flags/options to your application instance
      // when it is created
      api_host: get('API_HOST', 'http://localhost:3000'),
      api_prefix: get('API_PREFIX', 'api/v1')
        .trim()
        .replace(/^\/+|\/+$/g, ''),
      frontend_host: get('FRONTEND_HOST', 'http://localhost:4200'),
      brand_name: get('BRAND_NAME', 'Corebase'),
      support_email: get('SUPPORT_EMAIL'),
      stripe_publishable_key: get('STRIPE_PUBLISHABLE_KEY'),
      turnstile_site_key: get('TURNSTILE_SITE_KEY') || null,

      // Optional third-party services; each one stays unused while empty.
      mixpanel_token: get('MIXPANEL_TOKEN'),
      mixpanel_api_host: get('MIXPANEL_API_HOST'),
      firebase_config: firebaseConfig,
      meta_pixel_id: get('META_PIXEL_ID'),
      google_maps_api_key: get('GOOGLE_MAPS_API_KEY'),
      ipinfo_token: get('IPINFO_TOKEN'),
    },
  };

  if (get('ROLLBAR_ENDPOINT')) {
    ENV.rollbar.endpoint = get('ROLLBAR_ENDPOINT');
  }

  if (environment === 'test') {
    // Testem prefers this...
    ENV.locationType = 'none';

    // keep test console output quieter
    ENV.APP.LOG_ACTIVE_GENERATION = false;
    ENV.APP.LOG_VIEW_LOOKUPS = false;

    ENV.APP.rootElement = '#ember-testing';
    ENV.APP.autoboot = false;
    ENV.APP.integration_control = process.env.INTEGRATION_CONTROL;
  }

  return ENV;
};
