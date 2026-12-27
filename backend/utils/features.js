// Which optional services this server has. Read when asked for, so that there is one answer
// for whoever uses a service and for the clients, which hide what can not work.
const {stripeReady} = require('./stripe_config');
const set = (...names) => names.every((name) => Boolean(process.env[name]?.trim()));
const isDevelopment = () => process.env.NODE_ENV === 'development';
const configuredIds = (name) => (process.env[name] || '').split(',').map((id) => id.trim()).filter(Boolean);

const features = {
    email: () => set('MAILGUN_API_KEY', 'MAIL_DOMAIN'),
    // Development servers send no SMS and accept a fixed code. Elsewhere sending needs a security check.
    sms: () => isDevelopment() || set('TWILIO_ACCOUNT_SID', 'TWILIO_AUTH_TOKEN', 'TWILIO_SERVICE_SID', 'TURNSTILE_SECRET_KEY'),
    // Whether sending an SMS takes the token of a security check. The web app shows one of its own;
    // the mobile app needs the page of routes/security_check.
    security_check: () => set('TURNSTILE_SECRET_KEY'),
    security_check_page: () => set('TURNSTILE_SECRET_KEY', 'TURNSTILE_SITE_KEY'),
    card_payments: stripeReady,
    apple_sign_in: () => configuredIds('APPLE_CLIENT_IDS').length > 0,
    google_sign_in: () => configuredIds('GOOGLE_CLIENT_IDS').length > 0,
    facebook_sign_in: () => set('FACEBOOK_APP_ID', 'FACEBOOK_APP_SECRET'),
    file_uploads: () => set('S3_BUCKET'),
    push: () => set('FIREBASE_SERVICE_ACCOUNT_PATH') || set('FIREBASE_SERVICE_ACCOUNT_DIR'),
};

const isEnabled = (name) => features[name]();
const enabledFeatures = () => Object.fromEntries(Object.keys(features).map((name) => [name, isEnabled(name)]));

module.exports = {isEnabled, enabledFeatures, configuredIds};
