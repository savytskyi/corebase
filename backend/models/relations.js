const knex = require('./db');
const {userColumn} = require('./staff_links');
const {arrayToEmber, setRelation} = require('./ember');
const {userView, viewerLevel} = require('../utils/visibility');

const ROLE_FLAG_OF = {owners: 'is_owner', admins: 'is_admin', managers: 'is_manager', employees: 'is_employee'};

// People of one role linked through `table` (rows where `idKey` is `id`), as the viewer may see them.
async function addUserRelation(emberObject, idKey, id, table, relationName, viewer) {
    setRelation(emberObject, relationName, []);
    const links = await knex(table).where({[idKey]: id});
    if (links.length === 0) return emberObject;

    const businessId = links[0].business_id;
    const flag = ROLE_FLAG_OF[relationName] || 'is_customer';
    const memberships = await knex('user_businesses')
        .where({business_id: businessId, [flag]: true})
        .whereIn('user_id', links.map((link) => link[userColumn(table)]));
    const users = await knex('users').whereIn('id', memberships.map((row) => row.user_id)).whereNull('deleted_at');
    const level = await viewerLevel(viewer, businessId);
    return setRelation(emberObject, relationName, arrayToEmber(users.map((user) => userView(user, level)), 'user'));
}

// The venues or services linked through `table` (rows where `idKey` is `id`), of one business if given.
async function addLinkedItems(emberObject, type, table, idKey, id, businessId) {
    const column = type === 'venues' ? 'venue_id' : 'service_id';
    const links = await knex(table).where({[idKey]: id, ...(businessId ? {business_id: businessId} : {})});
    const items = await knex(type).whereIn('id', links.map((link) => link[column])).whereNull('deleted_at');
    return setRelation(emberObject, type, arrayToEmber(items, type === 'venues' ? 'venue' : 'service'));
}

module.exports = {addUserRelation, addLinkedItems};
