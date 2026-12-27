'use strict';
// Twilio Verify and Cloudflare Turnstile for a server in production mode, as strict as the real
// ones: a token works once, and a code only for the number it was sent to.
const crypto = require('crypto');

const ENVIRONMENT = {TWILIO_ACCOUNT_SID: 'ACmock', TWILIO_AUTH_TOKEN: 'mock', TWILIO_SERVICE_SID: 'VAmock',
    TURNSTILE_SECRET_KEY: 'secret_mock', TURNSTILE_SITE_KEY: '1x00000000000000000000AA'};
const CODE = '246810';
const SERVICE = 'twilio.verify.v2.services';

function fakePhone(h) {
    const tokens = new Set();
    const numbers = new Set();
    h.on('fetch', async (url, {body}) => {
        if (!url.endsWith('/turnstile/v0/siteverify')) return {ok: false, status: 404, json: async () => ({})};
        const success = body.get('secret') === ENVIRONMENT.TURNSTILE_SECRET_KEY && tokens.delete(body.get('response'));
        return {ok: true, status: 200, json: async () => ({success})};
    });
    h.on(`${SERVICE}.verifications.create`, async ({to}) => { numbers.add(to); return {status: 'pending'}; });
    h.on(`${SERVICE}.verificationChecks.create`, async ({to, code}) => {
        if (!numbers.has(to)) throw Object.assign(new Error('not found'), {status: 404});
        return {status: code === CODE && numbers.delete(to) ? 'approved' : 'pending'};
    });
    return {
        // What the widget hands out once somebody has passed the check.
        pass() {
            const token = crypto.randomUUID();
            tokens.add(token);
            return token;
        },
        sent: () => h.called(`${SERVICE}.verifications.create`).map(({args: [{to}]}) => to),
    };
}

module.exports = {ENVIRONMENT, CODE, fakePhone};
