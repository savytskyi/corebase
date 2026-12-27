// Single-use codes sent by email, typed in or carried by a link.
const crypto = require('crypto');
const knex = require('../db');
const {emailHTMLForLoginUser, emailHTMLForBusinessRegistration} = require('../../emails/templates');
const {sendEmail} = require('../../utils/mailer');
const {logError} = require('../../utils/log');
const {brandName} = require('../../utils/brand');
const {getEmberAddress} = require('../../utils/host_address');
const {NO_CODE} = require('./identity');

const CODE_LIFETIME_MS = 10 * 60 * 1000;
// No capital letters, and no "o" or "0".
const CODE_CHARACTERS = 'abcdefghijklmnpqrstuvwxyz123456789';

// Stores a new code on an account, replacing any earlier one and what it stood for.
//   pending_password: becomes the password when the code is used by somebody who knows it
//   pending_email:    the code proves this address, for the person signed in
async function issueCode(userId, pending = {}, db = knex) {
    const code = Array.from({length: 6}, () => CODE_CHARACTERS[crypto.randomInt(CODE_CHARACTERS.length)]).join('');
    await db('users').where({id: userId}).update({...NO_CODE, ...pending,
        one_time_email_password: code, one_time_email_password_created_at: new Date()});
    return code;
}

function codeMatches(user, code) {
    const stored = user.one_time_email_password;
    if (typeof stored !== 'string' || stored.length === 0 || typeof code !== 'string') return false;
    const age = Date.now() - new Date(user.one_time_email_password_created_at).getTime();
    const supplied = Buffer.from(code);
    const expected = Buffer.from(stored);
    return age < CODE_LIFETIME_MS && supplied.length === expected.length && crypto.timingSafeEqual(supplied, expected);
}

// The account as it is while its code is being used up, or null if someone else was faster.
async function lockForCode(trx, userId, code) {
    const user = await trx('users').where({id: userId}).forUpdate().first();
    return user && codeMatches(user, code) ? user : null;
}

// The request succeeded even if the message could not be sent; it can be repeated.
async function deliver(message) {
    try {
        await sendEmail(message);
    } catch (err) {
        logError('Code email failed', err);
    }
}

const sendCode = (email, code, business, name) =>
    deliver(emailHTMLForLoginUser(email, business ? business.display_name : brandName(), code, name));

const sendConfirmationLink = (email, code) =>
    deliver(emailHTMLForBusinessRegistration(email, `${getEmberAddress()}/signup/code/${encodeURIComponent(email)}/${code}`));

module.exports = {issueCode, codeMatches, lockForCode, sendCode, sendConfirmationLink};
