const knex = require('../db');
const {MANAGEMENT, STAFF, MEMBERS, hasRole, rolesIn, requireRole, requireRowRole} = require('../../utils/authz');
const {ForbiddenError, ValidationError} = require('../../utils/errors');
const {requireValidHours} = require('../../utils/validation');
const {lockEmployees} = require('../bookings/scheduling');
const tableName = 'employee_schedules';

async function getAll(user, employeeId, businessId) {
    if (!employeeId && !businessId) throw new ValidationError('Business id is required');
    if (employeeId && !businessId) {
        const rows = await knex(tableName).where({employee_id: employeeId}).orderBy('id');
        const allowed = new Map();
        for (const {business_id} of rows) {
            if (!allowed.has(business_id)) allowed.set(business_id, await hasRole(user, business_id, MEMBERS));
        }
        return rows.filter((row) => allowed.get(row.business_id));
    }
    await requireRole(user, businessId, MEMBERS);
    return knex(tableName).where({business_id: businessId, ...(employeeId ? {employee_id: employeeId} : {})}).orderBy('id');
}

function getById(id, user) {
    return requireRowRole(user, tableName, id, MEMBERS);
}

// Historical restrictions remain visible. Availability interprets them as ordinary shifts.
function requireGeneralShift(attributes) {
    if (attributes.service_id !== null && attributes.service_id !== undefined) throw new ValidationError('Service-specific employee shifts are not supported');
}

async function requireVenue(trx, venueId, businessId) {
    const venue = await trx('venues').where({id: venueId, business_id: businessId}).whereNull('deleted_at').forShare().first('id');
    if (!venue) throw new ForbiddenError();
}

async function requireEmployee(trx, employeeId, businessId) {
    const roles = await rolesIn(employeeId, businessId, trx);
    if (!STAFF.some((role) => roles.has(role))) throw new ForbiddenError();
}

async function create(attributes, user) {
    await requireRole(user, attributes.business_id, MANAGEMENT);
    requireGeneralShift(attributes);
    requireValidHours(attributes);
    return knex.transaction(async (trx) => {
        const {business_id, employee_id, venue_id} = attributes;
        await lockEmployees(trx, [employee_id]);
        await requireVenue(trx, venue_id, business_id);
        await requireEmployee(trx, employee_id, business_id);
        const now = new Date();
        const [schedule] = await trx(tableName).insert({...attributes, created_at: now, updated_at: now}).returning('*');
        return schedule;
    });
}

async function updateById(id, changes, user) {
    const schedule = await requireRowRole(user, tableName, id, MANAGEMENT);
    return knex.transaction(async (trx) => {
        const current = await trx(tableName).where({id: schedule.id}).forUpdate().first();
        if (!current) return null;
        if (changes.service_id !== current.service_id) requireGeneralShift(changes);
        requireValidHours({...current, ...changes});
        await lockEmployees(trx, [current.employee_id, changes.employee_id ?? current.employee_id]);
        if (changes.venue_id !== undefined) await requireVenue(trx, changes.venue_id, current.business_id);
        if (changes.employee_id !== undefined) await requireEmployee(trx, changes.employee_id, current.business_id);
        const [updated] = await trx(tableName).update({...changes, updated_at: new Date()}).where({id: current.id}).returning('*');
        return updated;
    });
}

async function deleteById(id, user) {
    const schedule = await requireRowRole(user, tableName, id, MANAGEMENT);
    await knex.transaction(async (trx) => {
        const current = await trx(tableName).where({id: schedule.id}).forUpdate().first();
        if (!current) return;
        await lockEmployees(trx, [current.employee_id]);
        await trx(tableName).where({id: current.id}).del();
    });
}

module.exports = {getAll, getById, create, updateById, deleteById};
