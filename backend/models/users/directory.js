// Reading users: the list of a business and single profiles.
const knex = require('../db');
const {usersWithMemberships} = require('../memberships');
const {STAFF, toId, rolesIn, hasRole, requireRow, pick} = require('../../utils/authz');
const {ForbiddenError} = require('../../utils/errors');
const {ownUser, userView, viewerLevel} = require('../../utils/visibility');
const {objectToEmber, arrayToEmber, moveRelationsToIncluded, filterUniqueObjects} = require('../ember');
const {addLinkedItems} = require('../relations');
const messageRooms = require('../message_rooms');
const notifications = require('../notifications');
const {mergeRoles, loadUser} = require('./records');
const {matchingMembers} = require('./list_filters');
const {paginate} = require('../../utils/pagination');
const {isProven} = require('./identity');

// Relations a client may ask to have included; never an arbitrary table name.
const INCLUDABLE_RELATIONS = ['venues', 'services', 'reviews', 'images'];

// Adds the requested relations to each object and returns the records to sideload. People
// may work for several businesses: only `businessId` is shown, unless it is one's own record.
async function includeRelations(emberObjects, include, businessId) {
    if (include === null || include === undefined) return [];
    let included = [];
    const names = [].concat(include).filter((name) => INCLUDABLE_RELATIONS.includes(name));
    for (const object of emberObjects) {
        object.relationships = object.relationships || {};
        for (const name of names) {
            if (name === 'venues') {
                await addLinkedItems(object, 'venues', 'user_venues', 'user_id', object.id, businessId);
            } else if (name === 'services') {
                await addLinkedItems(object, 'services', 'user_services', 'employee_id', object.id, businessId);
            } else {
                const query = knex(name).where({[name === 'reviews' ? 'employee_id' : 'user_id']: parseInt(object.id)});
                if (name === 'reviews') query.whereNull('deleted_at');
                // A photo without a business is the person's own.
                if (businessId) query.where((q) => q.where({business_id: businessId}).orWhereNull('business_id'));
                const rows = await query;
                object.relationships[name] = {data: arrayToEmber(rows, name)};
            }
            included = included.concat(object.relationships[name].data);
        }
    }
    return included;
}

// Who is linked to the service or venue asked for, as a query, or null when neither is. One of
// another business links nobody here.
function linkedUserIds(businessId, venueId, serviceId) {
    const ofBusiness = (table, id) => knex(table).select('id').where({id, business_id: businessId});
    if (serviceId) return knex('user_services').select('employee_id').whereIn('service_id', ofBusiness('services', serviceId));
    if (venueId) return knex('user_venues').select('user_id').whereIn('venue_id', ofBusiness('venues', venueId));
    return null;
}

// Text that is looked for as it is, although % and _ have a meaning in a pattern.
const containing = (text) => `%${text.replace(/[\\%_]/g, '\\$&')}%`;

// The ids of the members (and, for staff, invited people) of the business matching the role
// flags, by name.
function candidates({businessId, venueId, serviceId, roles, filter, search}, includeInvited) {
    const linked = linkedUserIds(businessId, venueId, serviceId);
    const matching = (table, flags) => {
        const query = knex(table).select('user_id').where({business_id: businessId});
        if (linked) query.whereIn('user_id', linked);
        for (const [column, value] of Object.entries(flags)) {
            if (value !== null && value !== undefined) query.where({[column]: value === 'true'});
        }
        return query;
    };
    const query = knex('users').select('users.id').whereNull('users.deleted_at').where((either) => {
        either.whereIn('users.id', matching('user_businesses', roles));
        if (includeInvited) {
            const {is_owner, ...invitable} = roles; // invitations have no owner flag
            either.orWhereIn('users.id', matching('invites', invitable));
        }
    });
    if (filter) {
        query.join(matchingMembers(businessId, filter).as('figures'), 'figures.id', 'users.id').select('figures.*');
    }
    if (search) {
        query.where((any) => any.whereILike('users.full_name', containing(search))
            .orWhereILike('users.email', containing(search))
            // The list may not show the number of somebody who was only invited.
            .orWhere((member) => member.whereILike('users.phone_number', containing(search))
                .whereIn('users.id', matching('user_businesses', {}))));
    }
    return query.orderByRaw('lower(users.full_name) nulls first, users.id');
}

function invitedUsers(userIds, businessId) {
    return knex('users')
        .select('users.*', 'invites.business_id', 'invites.user_id', 'invites.is_admin', 'invites.is_manager',
            'invites.is_employee', 'invites.is_customer')
        .leftJoin('invites', 'users.id', 'invites.user_id')
        .whereNull('users.deleted_at')
        .whereIn('users.id', userIds)
        .where({'invites.business_id': businessId});
}

const INVITED_ACCOUNT_FIELDS = ['id', 'full_name', 'email', 'business_id', 'user_id', 'is_admin', 'is_manager',
    'is_employee', 'is_customer'];

// The records of the people in `found`, in the same order.
async function usersOfBusiness(found, businessId, level) {
    const figures = new Map(found.map((row) => [row.id, row]));
    const userIds = [...figures.keys()];
    const inOrder = (users) => {
        const byId = new Map(mergeRoles(users).map((user) => [user.id, user]));
        return userIds.map((id) => byId.get(id)).filter(Boolean);
    };
    const members = await usersWithMemberships()
        .whereNull('users.deleted_at')
        .whereIn('users.id', userIds)
        .where({'user_businesses.business_id': businessId});
    for (const member of members) Object.assign(member, figures.get(member.id));
    if (level !== 'staff') return inOrder(members);

    // Invited people would otherwise be missing from the list.
    const memberIds = new Set(members.map((user) => user.id));
    const elsewhere = new Set();
    for (const table of ['user_businesses', 'invites']) {
        const rows = await knex(table).whereIn('user_id', userIds).whereNot({business_id: businessId}).select('user_id');
        rows.forEach((row) => elsewhere.add(row.user_id));
    }
    const invited = (await invitedUsers(userIds, businessId)).map((user) => {
        // Someone with their own account, or known to another business, has not agreed to share that yet.
        if (memberIds.has(user.id) || !(user.password || isProven(user) || elsewhere.has(user.id))) return user;
        return pick(user, INVITED_ACCOUNT_FIELDS);
    });
    return inOrder(members.concat(invited));
}

// The signed-in user with their unread counts.
async function getMe(user, businessId) {
    const {id} = user;
    const me = await loadUser(id, businessId);
    if (!me) throw new ForbiddenError();
    me.unread_rooms = await messageRooms.countUnread(id, businessId);
    me.unread_notifications = await notifications.countUnread(id, businessId);
    return {data: arrayToEmber([me], 'user'), included: []};
}

// Users are only ever listed within one business. Staff see everyone in it. Everybody
// else (customers, outsiders, anonymous booking pages) only sees its employees.
//
// Customers can be many and come in pages. The staff of a business are few, and booking pages
// need every one of them: a list of staff is complete.
async function getAll(user, {businessId, venueId, serviceId, roles, filter, search, include, page}) {
    if ((businessId === null || businessId === undefined) && venueId) {
        businessId = (await requireRow('venues', venueId)).business_id;
    }

    const level = await viewerLevel(user, businessId);
    if (level !== 'staff') {
        roles = {is_employee: 'true'};
        filter = null;
        search = null;
    }
    const query = candidates({businessId, venueId, serviceId, roles, filter, search}, level === 'staff');
    const isStaffList = ['is_owner', 'is_admin', 'is_manager', 'is_employee'].some((flag) => roles[flag] === 'true');
    const {rows, meta} = isStaffList ? {rows: await query} : await paginate(query, page);
    const users = await usersOfBusiness(rows, businessId, level);

    const data = arrayToEmber(users.map((u) => userView(u, level)), 'user');
    const included = await includeRelations(data, include, businessId);
    return {data, included: filterUniqueObjects(included), ...(meta ? {meta} : {})};
}

// The record of user `id` as `viewer` may see it, or null.
async function readableUser(id, businessId, viewer) {
    if (!id) return null;
    if (viewer && viewer.id === id) return ownUser(await loadUser(id));

    const memberships = await knex('user_businesses').where({user_id: id});
    const invitations = await knex('invites').where({user_id: id});
    const targets = [...new Set([...memberships, ...invitations].map((row) => row.business_id))];
    const preferred = toId(businessId);
    targets.sort((x, y) => (y === preferred) - (x === preferred));

    // 1. Staff of a business the person belongs to.
    for (const candidate of targets) {
        if (viewer && await hasRole(viewer, candidate, STAFF)) {
            const record = await loadUser(id, candidate);
            if (record) return userView(record, 'staff');
        }
    }
    // 2. Profiles of employees are public; other staff are visible to the business' customers.
    for (const membership of memberships) {
        if (preferred && !viewer && membership.business_id !== preferred) continue;
        const level = await viewerLevel(viewer, membership.business_id);
        const targetRoles = await rolesIn(id, membership.business_id);
        const isStaffMember = STAFF.some((role) => targetRoles.has(role));
        if (targetRoles.has('employee') || (level !== 'public' && isStaffMember)) {
            const record = await loadUser(id, membership.business_id);
            if (record && !record.deleted_at) return userView(record, level);
        }
    }
    return null;
}

async function getById(id, businessId, include, currentUser) {
    id = id === 'me' ? currentUser.id : toId(id);
    const record = await readableUser(id, businessId, currentUser);
    if (!record) return null;
    const data = objectToEmber(record, 'user');
    data.relationships = {};
    const included = await includeRelations([data], include, id === currentUser?.id ? undefined : record.business_id);
    // Kept as clients receive it: relations are sideloaded here and again from the object.
    return moveRelationsToIncluded({data, included}, data);
}

module.exports = {getAll, getMe, getById, readableUser};
