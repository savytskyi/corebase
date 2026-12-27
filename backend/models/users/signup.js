// A business owner registering.
const knex = require('../db');
const {ValidationError} = require('../../utils/errors');
const {isValidEmail, normalizeEmail} = require('../../utils/validators');
const {optionalPhoneNumber} = require('../../utils/phone_numbers');
const {requireStrongPassword, hashPassword} = require('../../utils/passwords');
const {accountForEmail, lockIdentity} = require('./identity');
const {issueCode, sendConfirmationLink} = require('./codes');

function signupFields({full_name, phone_number, password, ...rest}) {
    const email = normalizeEmail(rest.email);
    if (!isValidEmail(email)) throw new ValidationError('Please enter a valid email address');
    phone_number = optionalPhoneNumber(phone_number);
    requireStrongPassword(password, email);
    if (!full_name || full_name.length < 3) throw new ValidationError('Please provide a full name');
    return {email, full_name, phone_number};
}

// Somebody proved it, or a business already keeps records about it.
async function isInUse(db, user) {
    if (user.is_email_verified || user.password) return true;
    for (const table of ['user_businesses', 'invites', 'businesses']) {
        if (await db(table).where({user_id: user.id}).first('id')) return true;
    }
    return false;
}

// Registers an account whose password starts working when the emailed link is opened by
// somebody who knows it (see confirmEmailCode).
// For an account already in use the link only signs in: the person signing up may not be
// its owner, so nothing they typed is kept. The answer is the same either way.
async function createBusinessOwner(input) {
    const details = signupFields(input);
    const password = await hashPassword(input.password);

    const code = await knex.transaction(async (trx) => {
        await lockIdentity(trx, details.email);
        const now = new Date();
        let user = await accountForEmail(input.email, trx);
        if (user && await isInUse(trx, user)) return issueCode(user.id, {}, trx);
        if (user) {
            await trx('users').update({...details, is_root_user: true, updated_at: now}).where({id: user.id});
        } else {
            [user] = await trx('users').insert({...details, is_root_user: true, created_at: now, updated_at: now}).returning('id');
        }
        return issueCode(user.id, {pending_password: password}, trx);
    });
    await sendConfirmationLink(details.email, code);
    return {type: 'user', attributes: {email: details.email}};
}

module.exports = {createBusinessOwner};
