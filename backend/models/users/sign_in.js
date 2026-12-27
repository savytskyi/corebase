// Signing in: by email, emailed code, SMS code or a social provider.
const knex = require('../db');
const {addMembership} = require('../memberships');
const {findRow, rolesIn} = require('../../utils/authz');
const {ValidationError, ForbiddenError, UnavailableError} = require('../../utils/errors');
const {ownUser} = require('../../utils/visibility');
const {logError, reportError} = require('../../utils/log');
const {isValidEmail, normalizeEmail} = require('../../utils/validators');
const {passwordMatches} = require('../../utils/passwords');
const {verifyGoogle, verifyFacebook, verifyApple} = require('../../utils/social_identity');
const {requestedBusinessId} = require('./records');
const {createUser} = require('./create');
const {accountsWithEmail, accountForEmail, accountForPhone, lockIdentity, proveEmail, provePhone, refuseTaken, NO_CODE} = require('./identity');
const {isEnabled} = require('../../utils/features');
const {issueCode, codeMatches, lockForCode, sendCode, sendConfirmationLink} = require('./codes');

const {TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_SERVICE_SID} = process.env;
// SMS login is optional: the client is only built when a code is actually sent.
let twilio;
function smsVerification() {
    if (!TWILIO_ACCOUNT_SID || !TWILIO_AUTH_TOKEN || !TWILIO_SERVICE_SID) {
        throw new UnavailableError('SMS sign in is not configured on this server');
    }
    twilio = twilio || require('twilio')(TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN);
    return twilio.verify.v2.services(TWILIO_SERVICE_SID);
}

// The account with this address and password, or null. Takes as long when there is none.
async function accountByPassword(email, password) {
    const accounts = (await accountsWithEmail(email)).filter((user) => user.password);
    if (accounts.length === 0) await passwordMatches(password, null);
    for (const user of accounts) {
        if (await passwordMatches(password, user.password)) return user;
    }
    return null;
}

// Whoever typed the password may not own the address: that takes the link sent to it.
async function loginWithPassword(email, password) {
    const user = await accountByPassword(email, password);
    if (!user || user.is_email_verified) return user;
    await sendConfirmationLink(user.email, await issueCode(user.id, {pending_password: user.password}));
    throw new ForbiddenError(isEnabled('email') ? 'Please confirm your email address first. We have sent you a link.'
        : 'Please confirm your email address first. This server sends no email: ask whoever runs it for the link.');
}

// Development servers send no SMS and accept 111111.
async function sendPhoneNumberVerification(phoneNumber) {
    if (process.env.NODE_ENV === 'development') return null;
    try {
        return await smsVerification().verifications.create({to: phoneNumber, channel: 'sms'});
    } catch (err) {
        if (err instanceof UnavailableError) throw err;
        // Twilio answers 400 for a number that can not receive messages.
        if (err.status === 400) {
            logError('Verification SMS refused', err);
            throw new ValidationError('We could not send a code to this phone number');
        }
        reportError('Verification SMS failed', err);
        throw new UnavailableError('We could not send the code. Please try again later.');
    }
}

async function isApprovedCode(phoneNumber, code) {
    if (process.env.NODE_ENV === 'development') return code === '111111';
    try {
        const check = await smsVerification().verificationChecks.create({to: phoneNumber, code});
        return check.status === 'approved';
    } catch (err) {
        // Twilio knows of no code for this number: it expired, was used, or was never sent.
        if (err.status === 404) return false;
        throw err;
    }
}

// With `signedInUser` the number is added to their account, otherwise its holder signs in.
async function loginWithPhoneNumber(phoneNumber, verificationCode, businessId, businessUrlHandle, signedInUser) {
    businessId = await requestedBusinessId(businessId, businessUrlHandle);
    if (!(await isApprovedCode(phoneNumber, verificationCode))) throw new ValidationError('Verification Failed');

    const known = await refuseTaken(() => knex.transaction(async (trx) => {
        await lockIdentity(trx, phoneNumber);
        let user;
        if (signedInUser) {
            [user] = await trx('users').update({phone_number: phoneNumber, is_phone_verified: true, updated_at: new Date()})
                .where({id: signedInUser.id}).returning('*');
        } else {
            const holder = await accountForPhone(phoneNumber, businessId, trx);
            user = holder && await provePhone(trx, holder);
        }
        const where = user && {user_id: user.id, business_id: businessId};
        if (user && businessId && !(await trx('user_businesses').where(where).first())) {
            await addMembership({...where, is_customer: true}, trx);
        }
        return user;
    }));
    if (known) return ownUser(known);
    const {object} = await refuseTaken(() => createUser({phone_number: phoneNumber, is_phone_verified: true, is_customer: true}, businessId));
    return ownUser(object);
}

// Emails a code. Answers the same whether or not the address has an account. The person
// joins the business once the code has been confirmed (see /users/email-confirmation).
async function loginWithEmailCode(input, businessId, businessUrlHandle, signedInUser) {
    const email = normalizeEmail(input);
    if (!isValidEmail(email)) throw new ValidationError('Please enter a valid email address');
    if (!isEnabled('email')) throw new UnavailableError('Email codes are not configured on this server');
    const business = await findRow('businesses', await requestedBusinessId(businessId, businessUrlHandle));

    if (signedInUser) {
        const code = await issueCode(signedInUser.id, {pending_email: email});
        return sendCode(email, code, business, signedInUser.full_name);
    }
    const {user, code} = await knex.transaction(async (trx) => {
        await lockIdentity(trx, email);
        const user = await accountForEmail(input, trx) || (await createUser({email}, null, trx)).object;
        return {user, code: await issueCode(user.id, {}, trx)};
    });
    return sendCode(user.email, code, business, user.full_name);
}

// The account a code sent to the address opens, or null.
//
// Opening a link shows who reads the mailbox, not who asked for it: anybody can sign up with
// somebody else's address. So a password waiting for the code takes effect only for a person
// who knows it. Whoever did not choose it can sign up again, or sign in with a code.
async function confirmEmailCode(email, code, password) {
    for (const {id, pending_email, ...user} of await accountsWithEmail(email)) {
        // A code for a signed-in person proves another address than the account shows.
        if (pending_email || !codeMatches(user, code)) continue;
        const confirmed = await refuseTaken(() => knex.transaction(async (trx) => {
            const locked = await lockForCode(trx, id, code);
            if (!locked || normalizeEmail(locked.email) !== normalizeEmail(email)) return null;
            if (locked.pending_password && !(await passwordMatches(password, locked.pending_password))) {
                throw new ForbiddenError(password ? 'This is not the password you signed up with'
                    : 'Please enter the password you signed up with', 'password_required');
            }
            return proveEmail(trx, locked, locked.pending_password);
        }));
        if (confirmed) return confirmed;
    }
    return null;
}

// A signed-in person proves an address with the code sent to it; it becomes theirs.
async function confirmOwnEmail(signedInUser, input, code) {
    const email = normalizeEmail(input);
    return refuseTaken(() => knex.transaction(async (trx) => {
        const user = await lockForCode(trx, signedInUser.id, code);
        if (!user || !email || user.pending_email !== email) return null;
        const [updated] = await trx('users').update({...NO_CODE, email, is_email_verified: true, updated_at: new Date()})
            .where({id: user.id}).returning('*');
        return updated;
    }));
}

// After an email address has been proven: make the person a customer of the business they signed in to.
async function joinAsCustomer(user, businessId) {
    if (!businessId || (await rolesIn(user.id, businessId)).size > 0) return;
    await addMembership({business_id: businessId, user_id: user.id, is_customer: true});
}

// Signs in the person the provider vouched for. `profile` is whatever the client
// sent; only a display name is taken from it, and only for a new account.
async function loginWithVerifiedIdentity(column, identity, profile, requestedId) {
    const businessId = await requestedBusinessId(requestedId);
    const linked = await knex('users').whereNull('deleted_at').where({[column]: identity.subject});
    const email = normalizeEmail(identity.email);
    const emailAgrees = (row) => !row.email || !email || normalizeEmail(row.email) === email;

    // Links stored before tokens were verified were client supplied, so a link
    // alone is not trusted when the account belongs to a different address.
    const user = linked.find(emailAgrees) || await accountForEmail(identity.email);
    if (!user && linked.length > 0) {
        throw new ForbiddenError('This social account can not be used to sign in. Please use email or phone.');
    }
    if (!user) {
        const fullName = identity.name || profile?.full_name || null;
        const {object} = await refuseTaken(() => createUser({
            email: email || null,
            full_name: fullName,
            [column]: identity.subject,
            is_email_verified: Boolean(email),
            is_customer: true,
        }, businessId));
        return ownUser(object);
    }
    return ownUser(await refuseTaken(() => knex.transaction(async (trx) => {
        const [current] = await trx('users').update({[column]: identity.subject, updated_at: new Date()})
            .where({id: user.id}).returning('*');
        // The provider's word is as good as a code sent to the address.
        if (!email || normalizeEmail(current.email) !== email || current.is_email_verified) return current;
        const takenByOther = (await accountsWithEmail(email, trx)).some((row) => row.is_email_verified);
        return takenByOther ? current : proveEmail(trx, current);
    })));
}

const loginWithFacebook = async (profile, accessToken, businessId) =>
    loginWithVerifiedIdentity('facebook_id', await verifyFacebook(accessToken), profile, businessId);
const loginWithApple = async (profile, idToken, businessId) =>
    loginWithVerifiedIdentity('apple_id', await verifyApple(idToken), profile, businessId);
const loginWithGoogle = async (profile, authHeaders, businessId) =>
    loginWithVerifiedIdentity('google_id', await verifyGoogle(authHeaders), profile, businessId);

module.exports = {requestedBusinessId, accountByPassword, loginWithPassword, sendPhoneNumberVerification, loginWithPhoneNumber, loginWithEmailCode,
    confirmEmailCode, confirmOwnEmail, joinAsCustomer, loginWithFacebook, loginWithApple, loginWithGoogle};
