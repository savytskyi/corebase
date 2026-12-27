const {belongsToBusiness} = require('../utils/authz');

const userColumn = (table) => (table === 'user_services' ? 'employee_id' : 'user_id');
const relationIds = (relation, type) => relation
    .filter((entry) => entry.type === type && entry.id !== null && entry.id !== undefined)
    .map((entry) => parseInt(entry.id));

const LINK_KEYS = {
    user_venues: ['user_id', 'venue_id'],
    user_services: ['employee_id', 'service_id'],
    service_venues: ['service_id', 'venue_id'],
};

// A link that exists already, or that another request adds at the same moment, is left as it is.
async function addLinks(db, table, rows) {
    if (rows.length > 0) await db(table).insert(rows).onConflict(LINK_KEYS[table]).ignore();
}

async function replaceLinks(db, table, removeIds, rows) {
    if (removeIds.length > 0) await db(table).del().whereIn('id', removeIds);
    await addLinks(db, table, rows);
}

const ROLE_FLAG_OF = {admins: 'is_admin', managers: 'is_manager', employees: 'is_employee', endUsers: 'is_customer'};

// Sets which people of one role are linked to a venue or service.
// `table` is user_venues or user_services; `role` is a relationship name of ROLE_FLAG_OF.
async function setLinkedUsers(db, table, role, relation, targetId, businessId) {
    // Only people who already belong to this business can be linked to it.
    const userIds = [];
    for (const id of new Set(relationIds(relation, 'users'))) {
        if (await belongsToBusiness(id, businessId, db)) userIds.push(id);
    }

    const targetColumn = table === 'user_services' ? 'service_id' : 'venue_id';
    const column = userColumn(table);
    const inRole = (await db('user_businesses').where({business_id: businessId, [ROLE_FLAG_OF[role]]: true}))
        .map((row) => row.user_id);
    const current = await db(table).where({[targetColumn]: targetId});
    const currentIds = current.map((link) => link[column]);

    // Only links of users in the role being edited may be removed.
    const remove = current.filter((link) => inRole.includes(link[column]) && !userIds.includes(link[column]))
        .map((link) => link.id);
    const add = userIds.filter((id) => !currentIds.includes(id))
        .map((id) => ({business_id: businessId, enabled: true, [column]: id, [targetColumn]: targetId}));
    await replaceLinks(db, table, remove, add);
}

// Sets which venues or services (`type`) something is linked to. `owner` is the column
// that identifies it in the link table, e.g. {table: 'user_venues', owner: 'user_id'}.
async function setLinkedItems(db, {table, owner, type}, relation, ownerId, businessId) {
    const itemColumn = type === 'venues' ? 'venue_id' : 'service_id';
    const wanted = [...new Set(relationIds(relation, type))];
    // Never link, or unlink, anything of another business.
    const possible = (await db(type).where({business_id: businessId})).map((row) => row.id);
    const current = await db(table).where({[owner]: ownerId});
    const currentIds = current.map((link) => link[itemColumn]);

    const remove = current.filter((link) => possible.includes(link[itemColumn]) && !wanted.includes(link[itemColumn]))
        .map((link) => link.id);
    const add = wanted.filter((id) => possible.includes(id) && !currentIds.includes(id))
        .map((id) => ({business_id: businessId, enabled: true, [owner]: ownerId, [itemColumn]: id}));
    await replaceLinks(db, table, remove, add);
}

module.exports = {userColumn, addLinks, setLinkedUsers, setLinkedItems};
