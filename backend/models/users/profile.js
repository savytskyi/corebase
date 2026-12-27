// Changing and removing users.
const knex = require('../db');
const {OWNERS, MANAGEMENT, STAFF, hasRole, rolesIn, toId, requireRole, requireRow, belongsToBusiness} = require('../../utils/authz');
const {ValidationError, ForbiddenError, ConflictError} = require('../../utils/errors');
const {ownUser, userView} = require('../../utils/visibility');
const {isValidEmail, normalizeEmail} = require('../../utils/validators');
const {optionalPhoneNumber} = require('../../utils/phone_numbers');
const {requireStrongPassword, hashPassword} = require('../../utils/passwords');
const {setLinkedItems} = require('../staff_links');
const {lockEmployees} = require('../bookings/scheduling');
const {loadUser} = require('./records');
const {NO_CODE, endSessions} = require('./identity');
const {requireRecentSignIn} = require('./recent_sign_in');
const {closeAccount} = require('./closing');

const RELATION_TABLES = {
    venues: {table: 'user_venues', owner: 'user_id', type: 'venues'},
    services: {table: 'user_services', owner: 'employee_id', type: 'services'},
};

async function saveStaffLinks(db, relations, userId, businessId) {
    for (const [name, target] of Object.entries(RELATION_TABLES)) {
        if (relations?.[name]?.data) {
            await setLinkedItems(db, target, relations[name].data, userId, businessId);
        }
    }
}

// Validates a change to one's own account and returns the columns to write. A new address
// or number is contact information until it is confirmed (see identity.js). Nothing is said
// about one that belongs to somebody else: that comes out when it can not be confirmed.
async function ownChanges(input, user, proof) {
    const changes = {...input};
    if ('email' in changes) changes.email = changes.email === null ? null : normalizeEmail(changes.email);
    const emailChanged = 'email' in changes && changes.email !== user.email;
    if (emailChanged && changes.email !== normalizeEmail(user.email)) {
        if (!isValidEmail(changes.email)) throw new ValidationError('Please enter a valid email address');
        // A code sent to the old address says nothing about the new one.
        Object.assign(changes, NO_CODE, {is_email_verified: false});
    } else {
        delete changes.email; // the same address, however it is spelled
    }
    // A stored number is not checked again: it may be older than the rules.
    const phoneTyped = 'phone_number' in changes && (changes.phone_number || null) !== user.phone_number;
    if (phoneTyped) changes.phone_number = optionalPhoneNumber(changes.phone_number);
    if (phoneTyped && changes.phone_number !== user.phone_number) {
        changes.is_phone_verified = false;
    } else {
        delete changes.phone_number;
    }
    if ('password' in changes) requireStrongPassword(changes.password, changes.email || user.email);
    if (['email', 'phone_number', 'password'].some((key) => key in changes)) await requireRecentSignIn(user, proof);
    if ('password' in changes) {
        changes.password = await hashPassword(changes.password);
        Object.assign(changes, NO_CODE);
    }
    changes.updated_at = new Date();
    return changes;
}

// `proof` tells who is asking (see recent_sign_in.js). A new password ends every session but theirs.
async function updateById(id, input, relations, businessId, user, proof) {
    id = toId(id);
    if (id === user.id) {
        const changes = await ownChanges(input, user, proof);
        // Assigning yourself to venues or services requires working at the business.
        const mayLink = await hasRole(user, businessId, STAFF);
        return knex.transaction(async (trx) => {
            const changesLinks = mayLink && Object.keys(RELATION_TABLES).some((name) => relations?.[name]?.data);
            if (changesLinks) await lockEmployees(trx, [id]);
            const roles = changesLinks ? await rolesIn(id, businessId, trx) : new Set();
            const [row] = await trx('users').update(changes).where({id}).returning('*');
            if (!row) throw new Error('User update failed');
            if (changes.password) await endSessions(trx, id, proof.token);
            if (changesLinks && STAFF.some((role) => roles.has(role))) await saveStaffLinks(trx, relations, id, businessId);
            return ownUser(row);
        });
    }
    if (!(await hasRole(user, businessId, MANAGEMENT))) throw new ForbiddenError('User can not be updated');
    // Management can change the links of people of this business, and nothing else.
    if (!(await belongsToBusiness(id, businessId))) throw new ForbiddenError();
    await knex.transaction(async (trx) => {
        await lockEmployees(trx, [id]);
        if (!(await belongsToBusiness(id, businessId, trx))) throw new ForbiddenError();
        await saveStaffLinks(trx, relations, id, businessId);
    });
    return userView(await loadUser(id, businessId), 'staff') || {id};
}

// Removing yourself deletes the account. Removing someone else only removes them from the business.
async function deleteById(id, currentUser, businessId, proof) {
    id = toId(id);
    const isMe = currentUser.id === id;
    // Closing one's own account needs no business: the mobile app names none.
    if (!isMe && !businessId) throw new ValidationError('Business id is required');
    const manages = !isMe && await hasRole(currentUser, businessId, MANAGEMENT);
    if (!isMe && !manages) throw new ForbiddenError('User can\'t be removed');

    await requireRow('users', id);
    if (await knex('businesses').where({user_id: id, ...(isMe ? {} : {id: businessId})}).first('id')) {
        throw new ConflictError('Can not remove business owner');
    }
    if (isMe) {
        await requireRecentSignIn(currentUser, proof);
        await closeAccount(currentUser);
        return;
    }
    const roles = await rolesIn(id, businessId);
    if (MANAGEMENT.some((role) => roles.has(role))) await requireRole(currentUser, businessId, OWNERS);

    const where = {user_id: id, business_id: businessId};
    await knex.transaction(async (trx) => {
        await lockEmployees(trx, [id]);
        await trx('user_businesses').del().where(where);
        await trx('invites').del().where(where);
    });
}

module.exports = {updateById, deleteById};
