// Creating an account, or linking an existing one to a business.
const knex = require('../db');
const {randomUUID} = require('crypto');
const {addMembership, addInvite} = require('../memberships');
const {pick} = require('../../utils/authz');
const {normalizeEmail} = require('../../utils/validators');
const {createStripeCustomer} = require('./stripe_customer');
const {accountForEmail, accountForPhone, lockIdentity} = require('./identity');

// Columns that may be set when an account is created.
const NEW_USER_COLUMNS = ['full_name', 'email', 'phone_number', 'image_url', 'gender', 'birthdate',
    'employee_short_description', 'employee_long_description', 'apple_id', 'google_id', 'facebook_id',
    'is_phone_verified', 'is_email_verified'];

// Database part of createUser. Finds the account the email address belongs to or, without
// one, the phone number. An account that already exists is never modified here: the caller
// may only be linking it to a business.
// Staff roles become an invitation; anything else a membership.
async function insertAccount(db, attributes, businessId) {
    const record = pick(attributes, NEW_USER_COLUMNS);
    if (record.email) record.email = normalizeEmail(record.email);
    if (record.email || record.phone_number) await lockIdentity(db, record.email || record.phone_number);
    let user;
    if (record.email) user = await accountForEmail(record.email, db);
    else if (record.phone_number) user = await accountForPhone(record.phone_number, businessId, db);
    if (!user) {
        const now = new Date();
        [user] = await db('users')
            .insert({...record, is_root_user: false, created_at: now, updated_at: now})
            .returning('*');
    }

    let inviteCode = null;
    if (businessId === null || businessId === undefined) return {user, inviteCode};
    if (await db('user_businesses').where({user_id: user.id, business_id: businessId}).first()) {
        return {user, inviteCode};
    }
    const roles = {
        is_customer: attributes.is_customer === true,
        is_admin: attributes.is_admin === true,
        is_manager: attributes.is_manager === true,
        is_employee: attributes.is_employee === true,
    };
    if (roles.is_admin || roles.is_manager || roles.is_employee) {
        inviteCode = randomUUID();
        await addInvite({business_id: businessId, user_id: user.id, ...roles,
            invite_accepted: false, invite_code: inviteCode}, db);
    } else {
        await addMembership({business_id: businessId, user_id: user.id, ...roles}, db);
    }
    return {user, inviteCode};
}

// Runs after the account is committed: Stripe is never called inside a transaction.
async function withStripeCustomer(user, attributes, businessId) {
    return attributes.is_customer === true && businessId ? createStripeCustomer(user, businessId) : user;
}

async function createUser(attributes, businessId, db = knex) {
    const {user, inviteCode} = await db.transaction((trx) => insertAccount(trx, attributes, businessId));
    return {object: await withStripeCustomer(user, attributes, businessId), inviteCode};
}

module.exports = {insertAccount, withStripeCustomer, createUser};
