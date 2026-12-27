const knex = require('../db');
const {MANAGEMENT, MEMBERS, requireRole, requireRowRole, hasRole, findRow} = require('../../utils/authz');
const tableName = 'faqs';

async function getAll(user, businessId) {
    await requireRole(user, businessId, MEMBERS);
    return knex(tableName).where({business_id: businessId}).orderBy('id');
}

// Null for people outside the business, as if there were none.
async function getById(id, user) {
    const faq = await findRow(tableName, id);
    return faq && await hasRole(user, faq.business_id, MEMBERS) ? faq : null;
}

async function create(attributes, user) {
    await requireRole(user, attributes.business_id, MANAGEMENT);
    const [faq] = await knex(tableName).insert(attributes).returning('*');
    return faq;
}

async function updateById(id, changes, user) {
    const faq = await requireRowRole(user, tableName, id, MANAGEMENT);
    if (Object.keys(changes).length === 0) return faq;
    const [updated] = await knex(tableName).update(changes).where({id: faq.id}).returning('*');
    return updated;
}

async function deleteById(id, user) {
    const faq = await requireRowRole(user, tableName, id, MANAGEMENT);
    await knex(tableName).del().where({id: faq.id});
}

module.exports = {getAll, getById, create, updateById, deleteById};
