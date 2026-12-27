const knex = require('../db');
const {MANAGEMENT, requireRowRole, findRow} = require('../../utils/authz');
const tableName = 'legal_documents';

// Legal documents are public: visitors must be able to read them before signing up.
function getAll(businessId) {
    return knex(tableName).where({business_id: businessId});
}

function getById(id) {
    return findRow(tableName, id);
}

async function updateById(id, changes, user) {
    const document = await requireRowRole(user, tableName, id, MANAGEMENT);
    const [updated] = await knex(tableName).update({...changes, updated_at: new Date()}).where({id: document.id}).returning('*');
    return updated;
}

async function deleteById(id, user) {
    const document = await requireRowRole(user, tableName, id, MANAGEMENT);
    await knex(tableName).del().where({id: document.id});
}

module.exports = {getAll, getById, updateById, deleteById};
