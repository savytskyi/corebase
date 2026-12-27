const knex = require('../db');
const {requireRole, requireRowRole, findRow, MANAGEMENT} = require('../../utils/authz');
const {ConflictError} = require('../../utils/errors');
const {requireValidHours} = require('../../utils/validation');
const tableName = 'venues';
const emberModelName = 'venue';
const {objectToEmber, moveRelationsToIncluded} = require('../ember');
const {businessIdsOf} = require('../memberships');
const {addLinks, setLinkedUsers, setLinkedItems} = require('../staff_links');
const {addUserRelation, addLinkedItems} = require('../relations');

// Venues are public. Without a business: those of every business the user belongs to.
async function getAll(user, businessId) {
    const businessIds = businessId ? [businessId] : await businessIdsOf(user.id);
    return knex(tableName).whereIn('business_id', businessIds).whereNull('deleted_at').orderBy('id');
}

async function getById(id, user, includeModel) {
    const obj = await findRow(tableName, id);
    if (!obj || obj.deleted_at) return null;

    const venue = objectToEmber(obj, emberModelName);
    const include = includeModel ?? [];
    for (const role of ['managers', 'employees']) {
        if (include.includes(role)) await addUserRelation(venue, 'venue_id', obj.id, 'user_venues', role, user);
    }
    if (include.includes('services')) await addLinkedItems(venue, 'services', 'service_venues', 'venue_id', obj.id);
    return moveRelationsToIncluded({data: venue, included: []}, venue);
}

// A new venue offers every service, and everybody works there.
async function create(attributes, user) {
    const businessId = attributes.business_id;
    await requireRole(user, businessId, MANAGEMENT);
    requireValidHours(attributes);
    // The row and its links to staff and services are saved together or not at all.
    return knex.transaction(async (trx) => {
        const now = new Date();
        const [venue] = await trx(tableName).insert({...attributes, created_at: now, updated_at: now}).returning('*');
        const services = await trx('services').where({business_id: businessId}).whereNull('deleted_at');
        const staff = await trx('user_businesses').where({business_id: businessId})
            .where((q) => q.where({is_employee: true}).orWhere({is_manager: true}));
        await addLinks(trx, 'service_venues',
            services.map(({id}) => ({service_id: id, venue_id: venue.id, business_id: businessId})));
        await addLinks(trx, 'user_venues',
            staff.map(({user_id}) => ({venue_id: venue.id, user_id, business_id: businessId})));
        return venue;
    });
}

const ROLE_RELATIONS = ['managers', 'employees', 'endUsers', 'admins'];

async function saveRelations(db, relations, id, businessId) {
    for (const [name, relation] of Object.entries(relations || {})) {
        if (!relation?.data) continue;
        if (ROLE_RELATIONS.includes(name)) {
            await setLinkedUsers(db, 'user_venues', name, relation.data, id, businessId);
        } else if (name === 'services') {
            await setLinkedItems(db, {table: 'service_venues', owner: 'venue_id', type: 'services'}, relation.data, id, businessId);
        }
    }
}

async function updateById(id, changes, relations, user) {
    const {id: rowId} = await requireRowRole(user, tableName, id, MANAGEMENT);
    // The row and its links are saved together or not at all.
    return knex.transaction(async (trx) => {
        const current = await trx(tableName).where({id: rowId}).whereNull('deleted_at').forNoKeyUpdate().first();
        if (!current) return;
        requireValidHours({...current, ...changes});
        const [row] = await trx(tableName).update({...changes, updated_at: new Date()})
            .where({id: rowId}).whereNull('deleted_at').returning('*');
        if (row) await saveRelations(trx, relations, row.id, row.business_id);
        return row;
    });
}

// Kept, not removed: bookings and reviews still point at it. Undefined if it was deleted before.
async function deleteById(id, user) {
    const {id: rowId} = await requireRowRole(user, tableName, id, MANAGEMENT);
    return knex.transaction(async (trx) => {
        const venue = await trx(tableName).where({id: rowId}).whereNull('deleted_at').forNoKeyUpdate().first();
        if (!venue) return;
        const now = new Date();
        const activeItems = trx('booking_items').whereColumn('booking_id', 'bookings.id')
            .where({venue_id: rowId}).whereNull('cancelled_at').where('end_at', '>', now);
        const upcoming = await trx('bookings').where({business_id: venue.business_id})
            .whereNull('cancelled_at')
            .where((q) => q.where((appointment) => appointment.where({venue_id: rowId})
                .where((time) => time.where('end_at', '>', now).orWhere('start_at', '>', now))).orWhereExists(activeItems))
            .first('id');
        if (upcoming) throw new ConflictError('Move or cancel this venue’s active appointments before retiring it');
        const [row] = await trx(tableName).where({id: rowId}).update({deleted_at: now, updated_at: now}).returning('*');
        return row;
    });
}

module.exports = {
    getAll,
    getById,
    create,
    updateById,
    deleteById,
};
