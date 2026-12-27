const knex = require('../db');
const {MANAGEMENT, MEMBERS, hasRole, requireRole, requireRow} = require('../../utils/authz');
const {NotFoundError} = require('../../utils/errors');
const {statusFor} = require('../message_rooms');
const {userView, viewerLevel} = require('../../utils/visibility');
const tableName = 'messages';
const emberModelName = 'message';
const {objectToEmber, arrayToEmber, sideload, filterUniqueObjects} = require('../ember');
const {sendPush} = require('../../utils/push');
const {logError} = require('../../utils/log');

async function addRelations(emberObjects, level = 'public') {
    const users = await knex('users').whereIn('id', emberObjects.map((obj) => obj.attributes.user_id));
    const result = {data: emberObjects, included: []};
    for (const obj of emberObjects) {
        obj.relationships = {};
        const user = users.find(({id}) => id === obj.attributes.user_id);
        if (user) sideload(result, obj, 'user', objectToEmber(userView(user, level === 'staff' ? 'staff' : 'public'), 'user'));
    }
    return {...result, included: filterUniqueObjects(result.included)};
}

// The caller's place in the room. Rooms of other people do not exist for them, nor do those of
// a business they have left.
async function requireSeat(user, businessId, roomId) {
    const seat = await knex('room_users').where({business_id: businessId, room_id: roomId, user_id: user.id}).first();
    if (!seat || !(await hasRole(user, businessId, MEMBERS))) throw new NotFoundError('Could not find the room with given ID');
    return seat;
}

async function getAll(user, businessId, roomId, page) {
    const seat = await requireSeat(user, businessId, roomId);
    const query = knex(tableName).where({business_id: businessId, room_id: roomId});
    let hasMore = false;
    let messages;
    if (page) {
        const {after_id: after, before_id: before, page_size: size} = page;
        if (after !== undefined) query.where('id', '>', after);
        if (before !== undefined) query.where('id', '<', before);
        const rows = await query.orderBy('id', after === undefined ? 'desc' : 'asc').limit(size + 1);
        hasMore = rows.length > size;
        messages = rows.slice(0, size);
        if (after === undefined) messages.reverse();
    } else {
        messages = await query.orderBy('id');
    }
    const seen = messages.map((message) => ({...message, status: statusFor(user, message, seat.last_seen_message_id)}));
    const result = await addRelations(arrayToEmber(seen, emberModelName), await viewerLevel(user, businessId));
    return page ? {...result, meta: {has_more: hasMore}} : result;
}

async function create({business_id: businessId, room_id: roomId, message_body}, user) {
    await requireSeat(user, businessId, roomId);
    const message = await knex.transaction(async (trx) => {
        // Allocate IDs in room commit order so a polling cursor cannot skip a late commit.
        const room = await trx('message_rooms').where({id: roomId, business_id: businessId}).forUpdate().first('id');
        if (!room) throw new NotFoundError('Could not find the room with given ID');
        const now = new Date();
        const [row] = await trx(tableName).insert({business_id: businessId, room_id: roomId, message_body,
            user_id: user.id, status: 0, created_at: now, updated_at: now}).returning('*');
        return row;
    });

    // Everybody else in the room is told, if they still belong to the business.
    const others = (await knex('room_users').where({business_id: businessId, room_id: roomId}).whereNot({user_id: user.id})).map((row) => row.user_id);
    const members = [];
    for (const id of new Set(others)) {
        if (await hasRole({id}, businessId, MEMBERS)) members.push(id);
    }
    const devices = await knex('device_tokens').where({business_id: businessId}).whereIn('user_id', members);
    if (devices.length > 0) {
        sendPush(businessId, devices.map((device) => device.token), 'New Message', 'New message from ' + user.full_name)
            .catch((err) => logError('New message push failed', err)); // not awaited: it may be slow
    }

    const {data, included} = await addRelations([objectToEmber(message, emberModelName)], await viewerLevel(user, businessId));
    return {data: data[0], included: included[0]};
}

async function deleteById(id, user) {
    const message = await requireRow(tableName, id);
    if (message.user_id !== user.id) await requireRole(user, message.business_id, MANAGEMENT);
    await knex(tableName).del().where({id: message.id});
}

module.exports = {
    getAll,
    create,
    deleteById
};
