// Small business-scoped authorization helpers. Roles come from user_businesses;
// the user who created a business (businesses.user_id) always counts as its owner.
const knex = require('../models/db');
const {ForbiddenError, NotFoundError} = require('./errors');

const OWNERS = ['owner', 'admin'];
const MANAGEMENT = ['owner', 'admin', 'manager'];
const STAFF = ['owner', 'admin', 'manager', 'employee'];
const MEMBERS = ['owner', 'admin', 'manager', 'employee', 'customer'];

const MAX_ID = 2147483647; // int4

function toId(value) {
    const id = Number(value);
    return Number.isInteger(id) && id > 0 && id <= MAX_ID ? id : null;
}

// Inside a transaction pass it as `db`: asking the pool for another connection there can wait forever.
async function rolesIn(userId, businessId, db = knex) {
    const roles = new Set();
    userId = toId(userId);
    businessId = toId(businessId);
    if (!userId || !businessId) return roles;
    const rows = await db('user_businesses').where({user_id: userId, business_id: businessId, enabled: true});
    for (const row of rows) {
        for (const role of MEMBERS) {
            if (row[`is_${role}`] === true) roles.add(role);
        }
    }
    const owned = await db('businesses').where({id: businessId, user_id: userId}).first('id');
    if (owned) roles.add('owner');
    return roles;
}

async function hasRole(user, businessId, allowed) {
    if (!user) return false;
    const roles = await rolesIn(user.id, businessId);
    return allowed.some((role) => roles.has(role));
}

async function requireRole(user, businessId, allowed) {
    if (!(await hasRole(user, businessId, allowed))) {
        throw new ForbiddenError();
    }
}

// Has a role in the business, or has been invited to it.
async function belongsToBusiness(userId, businessId, db = knex) {
    if ((await rolesIn(userId, businessId, db)).size > 0) return true;
    if (!toId(userId) || !toId(businessId)) return false;
    return Boolean(await db('invites').where({user_id: toId(userId), business_id: toId(businessId)}).first('id'));
}

// Loads a row by id, or null for a missing/invalid id.
async function findRow(table, id) {
    id = toId(id);
    if (!id) return null;
    return (await knex(table).where({id}).first()) || null;
}

// The row, or a 404.
async function requireRow(table, id) {
    const row = await findRow(table, id);
    if (!row) throw new NotFoundError();
    return row;
}

// Loads a row and requires one of the roles in the business *that owns the row*.
async function requireRowRole(user, table, id, allowed) {
    const row = await requireRow(table, id);
    await requireRole(user, row.business_id, allowed);
    return row;
}

// Copy of only the listed keys that the client actually sent.
function pick(source, keys) {
    const result = {};
    for (const key of keys) {
        if (source && Object.prototype.hasOwnProperty.call(source, key) && source[key] !== undefined) {
            result[key] = source[key];
        }
    }
    return result;
}

module.exports = {OWNERS, MANAGEMENT, STAFF, MEMBERS, toId, rolesIn, hasRole, requireRole, belongsToBusiness, findRow, requireRow, requireRowRole, pick};
