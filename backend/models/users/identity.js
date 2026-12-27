// Which account an email address or phone number belongs to.
//
// Typing an address proves nothing: a signup, a manager adding a customer and a profile
// form can all name somebody else's. So an address or number identifies an account only
// once it was proven (is_email_verified, is_phone_verified). Until then it is contact
// information, and may appear on several accounts.
//
// An account nobody has proven anything about, such as a customer added by staff, goes to
// the first person who proves its address or number. Whatever could open it before that
// (password, sessions, codes) was set up by someone who had not, and stops working.
const knex = require('../db');
const {normalizeEmail} = require('../../utils/validators');
const {ConflictError} = require('../../utils/errors');

const isSet = (value) => value !== null && value !== undefined;

const isProven = (user) => user.is_email_verified === true || user.is_phone_verified === true
    || [user.apple_id, user.google_id, user.facebook_id].some(isSet);

// Every account showing the address: the proven one first, then the spelling that was typed.
// Several proven ones only exist where their addresses already differed by case.
async function accountsWithEmail(email, db = knex) {
    const address = normalizeEmail(email);
    if (!address) return [];
    return db('users').whereNull('deleted_at').whereRaw('lower(email) = ?', [address])
        .orderByRaw('(is_email_verified IS TRUE) DESC, (email = ?) DESC, id', [email.trim()]);
}

// The account of whoever owns the mailbox, or undefined.
async function accountForEmail(email, db = knex) {
    return (await accountsWithEmail(email, db)).find((user) => user.is_email_verified || !isProven(user));
}

// The account of whoever holds the phone, or undefined. Several businesses may have added
// the same person; the one they are signing in to goes first.
async function accountForPhone(phoneNumber, businessId, db = knex) {
    const users = await db('users').whereNull('deleted_at').where({phone_number: phoneNumber}).orderBy('id');
    const holder = users.find((user) => user.is_phone_verified);
    if (holder) return holder;
    // A signup is for the owner of its email address, who may have typed any number.
    const open = users.filter((user) => !isProven(user) && !user.is_root_user);
    if (open.length < 2 || !businessId) return open[0];
    const local = (await db('user_businesses').where({business_id: businessId})
        .whereIn('user_id', open.map((user) => user.id))).map((row) => row.user_id);
    return open.find((user) => local.includes(user.id)) || open[0];
}

// One at a time per address, so that two requests do not both create its account.
async function lockIdentity(trx, value) {
    await trx.raw("SELECT pg_advisory_xact_lock(hashtext('identity'), hashtext(?))", [value]);
}

const NO_CODE = {one_time_email_password: null, one_time_email_password_created_at: null, pending_password: null, pending_email: null};

async function endSessions(db, userId, exceptToken) {
    const tokens = db('bearer_tokens').del().where({user_id: userId});
    if (exceptToken) tokens.whereNot({token: exceptToken});
    await tokens;
}

// Someone who was not signed in proved the account's address. `password` is the only one
// they are known to have chosen.
async function proveEmail(db, user, password = null, changes = {}) {
    if (!user.is_email_verified) {
        changes = {...changes, is_email_verified: true, password};
        await endSessions(db, user.id);
    }
    const [updated] = await db('users').update({...changes, ...NO_CODE, updated_at: new Date()})
        .where({id: user.id}).returning('*');
    return updated;
}

async function provePhone(db, user) {
    if (user.is_phone_verified) return user;
    await endSessions(db, user.id);
    const [updated] = await db('users').update({...NO_CODE, password: null, is_phone_verified: true, updated_at: new Date()})
        .where({id: user.id}).returning('*');
    return updated;
}

// The database has the last word on who proved an address or number first.
async function refuseTaken(work) {
    try {
        return await work();
    } catch (err) {
        if (!['users_proven_email_unique', 'users_proven_phone_unique'].includes(err.constraint)) throw err;
        const what = err.constraint === 'users_proven_email_unique' ? 'email address' : 'phone number';
        throw new ConflictError(`This ${what} already belongs to another account.`);
    }
}

module.exports = {NO_CODE, isProven, accountsWithEmail, accountForEmail, accountForPhone, lockIdentity, endSessions,
    proveEmail, provePhone, refuseTaken};
