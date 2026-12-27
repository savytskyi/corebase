const knex = require('../db');
const {requireRole, requireRowRole, findRow, MANAGEMENT} = require('../../utils/authz');
const {ConflictError} = require('../../utils/errors');
const tableName = 'services';
const emberModelName = 'service';
const {objectToEmber, arrayToEmber, moveRelationsToIncluded} = require('../ember');
const {addLinks, setLinkedUsers, setLinkedItems} = require('../staff_links');
const {addUserRelation, addLinkedItems} = require('../relations');

// The services (in the shape clients read) with the relations they asked for.
async function withRelations(services, includeModel, user) {
    const include = includeModel ?? [];
    const included = [];
    for (const service of services) {
        if (include.includes('employees')) {
            await addUserRelation(service, 'service_id', service.id, 'user_services', 'employees', user);
        }
        if (include.includes('venues')) await addLinkedItems(service, 'venues', 'service_venues', 'service_id', service.id);
        included.push(...moveRelationsToIncluded({included: []}, service).included);
    }
    return {data: services, included};
}

// Services are public.
async function getAll(user, businessId, venueId, includeModel) {
    const query = knex(tableName).where({business_id: businessId}).whereNull('deleted_at');
    if (venueId) {
        query.whereIn('id', knex('service_venues').select('service_id').where({business_id: businessId, venue_id: venueId}));
    }
    return withRelations(arrayToEmber(await query.orderBy('id'), emberModelName), includeModel, user);
}

async function getById(id, user, includeModel) {
    const obj = await findRow(tableName, id);
    if (!obj || obj.deleted_at) return null;
    const result = await withRelations([objectToEmber(obj, emberModelName)], includeModel, user);
    return {...result, data: result.data[0]};
}

// A new service is offered at every venue, by every employee.
async function create(attributes, user) {
    const businessId = attributes.business_id;
    await requireRole(user, businessId, MANAGEMENT);
    const business = await findRow('businesses', businessId);
    // The row and its links to staff and venues are saved together or not at all.
    return knex.transaction(async (trx) => {
        // Serialize the first price with business currency edits.
        const current = await trx('businesses').where({id: businessId}).forShare().first('currency_code', 'currency_symbol');
        if (current.currency_code?.toLowerCase() !== business.currency_code?.toLowerCase()
            || current.currency_symbol !== business.currency_symbol) {
            throw new ConflictError('Currency changed. Please reload and review the service price');
        }
        const now = new Date();
        const [service] = await trx(tableName).insert({...attributes, created_at: now, updated_at: now}).returning('*');
        const venues = await trx('venues').where({business_id: businessId}).whereNull('deleted_at');
        const employees = await trx('user_businesses').where({business_id: businessId, is_employee: true});
        await addLinks(trx, 'service_venues',
            venues.map(({id}) => ({service_id: service.id, venue_id: id, business_id: businessId})));
        await addLinks(trx, 'user_services',
            employees.map(({user_id}) => ({service_id: service.id, employee_id: user_id, business_id: businessId})));
        return service;
    });
}

const ROLE_RELATIONS = ['managers', 'employees', 'endUsers', 'admins'];

async function saveRelations(db, relations, id, businessId) {
    for (const [name, relation] of Object.entries(relations || {})) {
        if (!relation?.data) continue;
        if (ROLE_RELATIONS.includes(name)) {
            await setLinkedUsers(db, 'user_services', name, relation.data, id, businessId);
        } else if (name === 'venues') {
            await setLinkedItems(db, {table: 'service_venues', owner: 'service_id', type: 'venues'}, relation.data, id, businessId);
        }
    }
}

async function updateById(id, changes, relations, user) {
    const {id: rowId} = await requireRowRole(user, tableName, id, MANAGEMENT);
    // The row and its links are saved together or not at all.
    return knex.transaction(async (trx) => {
        const [row] = await trx(tableName).update({...changes, updated_at: new Date()})
            .where({id: rowId}).whereNull('deleted_at').returning('*');
        if (row) await saveRelations(trx, relations, row.id, row.business_id);
        return row;
    });
}

// Kept, not removed: bookings and reviews still point at it. Undefined if it was deleted before.
async function deleteById(id, user) {
    const {id: rowId} = await requireRowRole(user, tableName, id, MANAGEMENT);
    const [row] = await knex(tableName).where({id: rowId}).whereNull('deleted_at')
        .update({deleted_at: new Date(), updated_at: new Date()}).returning('*');
    return row;
}

module.exports = {
    getAll,
    getById,
    create,
    updateById,
    deleteById,
};
