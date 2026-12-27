// Who belongs to which business: user_businesses and invites. Imports no other model.
const knex = require('./db');

const ROLE_FLAGS = ['is_owner', 'is_admin', 'is_manager', 'is_employee', 'is_customer'];
const MEMBERSHIP_COLUMNS = ['business_id', 'user_id', 'enabled', ...ROLE_FLAGS];

// Users joined with their memberships: one row per membership.
function usersWithMemberships(db = knex) {
    return db('users')
        .select('users.*', ...MEMBERSHIP_COLUMNS.map((column) => `user_businesses.${column}`))
        .leftJoin('user_businesses', 'users.id', 'user_businesses.user_id');
}

// The business ids of a user: all of them, or those where one of the flags is set.
async function businessIdsOf(userId, flags) {
    const rows = await knex('user_businesses').where({user_id: parseInt(userId)});
    return rows.filter((row) => !flags || flags.some((flag) => row[flag])).map((row) => row.business_id);
}

const flagsOf = (source) => Object.fromEntries(ROLE_FLAGS.map((flag) => [flag, source[flag] === true]));

// Gives the person these roles, in addition to any they have: there is one membership per
// person and business. One that was switched off stays off.
async function addMembership({business_id, user_id, ...roles}, db = knex) {
    const now = new Date();
    const added = ROLE_FLAGS.map((flag) => [flag, db.raw('user_businesses.?? or excluded.??', [flag, flag])]);
    const [membership] = await db('user_businesses')
        .insert({business_id, user_id, ...flagsOf(roles), enabled: true, created_at: now, updated_at: now})
        .onConflict(['user_id', 'business_id']).merge({...Object.fromEntries(added), updated_at: now})
        .returning('*');
    return membership;
}

const INVITE_DAYS = 7;

// The invitations that can still be accepted.
function openInvites(db = knex) {
    return db('invites').where({invite_accepted: false})
        .where('created_at', '>', new Date(Date.now() - INVITE_DAYS * 24 * 60 * 60 * 1000));
}

// One pending invitation per person and business. It takes the place of one that has expired.
async function addInvite(invite, db = knex) {
    const {business_id, user_id} = invite;
    const existing = await openInvites(db).where({business_id, user_id}).first();
    if (existing) return existing;
    await db('invites').del().where({business_id, user_id});
    const now = new Date();
    const [added] = await db('invites').insert({...invite, created_at: now, updated_at: now}).returning('*');
    return added;
}

module.exports = {ROLE_FLAGS, INVITE_DAYS, usersWithMemberships, businessIdsOf, addMembership, openInvites, addInvite};
