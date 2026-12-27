const knex = require('../db');
const {MEMBERS, requireRole, requireRow} = require('../../utils/authz');
const {ForbiddenError} = require('../../utils/errors');
const tableName = 'device_tokens';

// A device belongs to whoever registered it last: the app does so when somebody signs in. Only the
// device itself knows its token, so the person before them, who may never have signed out, is not
// using it any more and their messages must not appear on it.
async function create(attributes, user) {
    const existing = await knex(tableName).where({token: attributes.token}).first();
    if (existing?.user_id === user.id) return existing;
    await requireRole(user, attributes.business_id, MEMBERS);
    const owner = {...attributes, user_id: user.id};
    const [device] = await knex(tableName).insert(owner).onConflict('token').merge(owner).returning('*');
    return device;
}

async function deleteById(id, user) {
    const device = await requireRow(tableName, id);
    if (device.user_id !== user.id) throw new ForbiddenError();
    await knex(tableName).del().where({id: device.id});
}

async function deleteByToken(token, user) {
    await knex(tableName).del().where({token, user_id: user.id});
}

module.exports = {create, deleteById, deleteByToken};
