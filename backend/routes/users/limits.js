// Rate limits of the sign-in routes.
const {consumeRateLimits, getEnvInt} = require('../../utils/rate_limiter');
const {getClientNetwork} = require('../../utils/request_ip');
const {normalizeEmail} = require('../../utils/validators');

const PHONE_LIMITS = {
    send: {
        ip: [getEnvInt('PHONE_SMS_SEND_IP_LIMIT', 10), getEnvInt('PHONE_SMS_SEND_IP_WINDOW_SECONDS', 900)],
        number: [getEnvInt('PHONE_SMS_SEND_PHONE_LIMIT', 3), getEnvInt('PHONE_SMS_SEND_PHONE_WINDOW_SECONDS', 3600)],
        messages: ['Too many verification SMS requests from this network. Please try again later.',
            'Too many verification SMS requests for this phone number. Please try again later.'],
    },
    check: {
        ip: [getEnvInt('PHONE_SMS_CHECK_IP_LIMIT', 20), getEnvInt('PHONE_SMS_CHECK_IP_WINDOW_SECONDS', 900)],
        number: [getEnvInt('PHONE_SMS_CHECK_PHONE_LIMIT', 10), getEnvInt('PHONE_SMS_CHECK_PHONE_WINDOW_SECONDS', 900)],
        messages: ['Too many verification attempts from this network. Please try again later.',
            'Too many verification attempts for this phone number. Please try again later.'],
    },
};

function phoneRateLimits(ctx, phoneNumber, action) {
    const {ip, number, messages} = PHONE_LIMITS[action];
    const limit = (kind, value, [max, windowSeconds], message) =>
        ({key: `phone:${action}:${kind}:${encodeURIComponent(value)}`, limit: max, windowSeconds, message});
    return [
        limit('ip', getClientNetwork(ctx), ip, messages[0]),
        limit('number', phoneNumber, number, messages[1]),
    ];
}

// Password and emailed-code guesses are limited per network and per account, if one is named.
// The network goes first: once blocked, it can not use up the attempts of accounts too.
async function limitAttempts(ctx, action, account) {
    const windowSeconds = getEnvInt('AUTH_ATTEMPT_WINDOW_SECONDS', 900);
    const message = 'Too many attempts. Please try again later.';
    await consumeRateLimits([
        {key: `auth:${action}:ip:${encodeURIComponent(getClientNetwork(ctx))}`,
            limit: getEnvInt('AUTH_ATTEMPT_IP_LIMIT', 100), windowSeconds, message},
        ...(account === undefined ? [] : [{key: `auth:${action}:account:${encodeURIComponent(normalizeEmail(account))}`,
            limit: getEnvInt('AUTH_ATTEMPT_ACCOUNT_LIMIT', 10), windowSeconds, message}]),
    ]);
}

// Adding people sends email, and tells whether an address has an account.
async function limitInvitations(user) {
    await consumeRateLimits([{key: `auth:staff-invite:user:${user.id}`, limit: getEnvInt('STAFF_INVITE_LIMIT', 100),
        windowSeconds: getEnvInt('STAFF_INVITE_WINDOW_SECONDS', 3600), message: 'Too many people added. Please try again later.'}]);
}

module.exports = {phoneRateLimits, limitAttempts, limitInvitations};
