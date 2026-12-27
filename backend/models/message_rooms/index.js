const knex = require('../db');
const {MANAGEMENT, STAFF, MEMBERS, hasRole, requireRole, requireRow, toId} = require('../../utils/authz');
const {ForbiddenError, NotFoundError} = require('../../utils/errors');
const {userView, viewerLevel} = require('../../utils/visibility');
const tableName = 'message_rooms';
const emberModelName = 'message-room';
const {objectToEmber, arrayToEmber, sideload, filterUniqueObjects} = require('../ember');

const UNREAD = 1;
const READ = 2;
// Whether the person has read a message: their own always, others up to the last one they saw.
const statusFor = (user, message, lastSeenId) => (message.user_id === user.id || message.id <= lastSeenId ? READ : UNREAD);

// The people and the latest message of each room, sideloaded.
async function withRelations(rooms, user, level) {
    const ids = rooms.map((room) => room.id);
    const users = await knex('room_users').select('users.*', 'room_users.room_id')
        .join('users', 'users.id', 'room_users.user_id').whereIn('room_users.room_id', ids);
    const messages = await latestMessages(ids);

    const result = {data: arrayToEmber(rooms, emberModelName), included: []};
    for (const room of result.data) {
        const people = users.filter((person) => person.room_id === room.id)
            .map((person) => userView(person, level === 'staff' ? 'staff' : 'public'));
        const latest = messages.filter((message) => message.room_id === room.id)
            .map((message) => ({...message, status: statusFor(user, message, room.attributes.last_seen_message_id)}));
        sideload(result, room, 'users', arrayToEmber(people, 'user'));
        sideload(result, room, 'messages', arrayToEmber(latest, 'message'));
    }
    return {...result, included: filterUniqueObjects(result.included)};
}

function latestMessages(roomIds) {
    return knex('messages').distinctOn('room_id').whereIn('room_id', roomIds)
        .orderBy('room_id').orderBy('id', 'desc');
}

// The rooms of a person, with the last message they saw in each.
function roomsOf(userId) {
    return knex(tableName).select('message_rooms.*', 'room_users.last_seen_message_id')
        .join('room_users', 'message_rooms.id', 'room_users.room_id')
        .where({'room_users.user_id': userId});
}

async function getAll(user, businessId) {
    if (!(await hasRole(user, businessId, MEMBERS))) return {data: [], included: []};
    const rooms = await roomsOf(user.id).where({'room_users.business_id': businessId});
    // Nothing in the database stops a person from having two seats in a room.
    const unique = [...new Map(rooms.map((room) => [room.id, room])).values()];
    return withRelations(unique, user, await viewerLevel(user, businessId));
}

// The room these two already share, if any.
async function roomBetween(trx, firstId, secondId, businessId) {
    const memberships = await trx('room_users').where({business_id: businessId}).whereIn('user_id', [firstId, secondId]);
    const members = new Map();
    for (const {room_id, user_id} of memberships) {
        members.set(room_id, (members.get(room_id) || new Set()).add(user_id));
    }
    return [...members].filter(([, users]) => users.size === 2).map(([roomId]) => roomId).pop();
}

// A room is never left without its two people.
async function openRoom(trx, {title, description}, userId, recipientId, businessId) {
    const now = new Date();
    const stamps = {created_at: now, updated_at: now, business_id: businessId};
    const [room] = await trx(tableName).insert({...stamps, user_id: userId, title, description}).returning('id');
    await trx('room_users').insert([userId, recipientId]
        .map((id) => ({...stamps, room_id: room.id, user_id: id, status: 0})));
    return room.id;
}

// Opens the room of the caller and the recipient, or returns the one they have.
async function create({business_id: businessId, title, description}, recipientId, user) {
    // Both people must belong to the business; customers can only write to its staff.
    await requireRole(user, businessId, MEMBERS);
    const callerIsStaff = await hasRole(user, businessId, STAFF);
    if (!(await hasRole({id: recipientId}, businessId, callerIsStaff ? MEMBERS : STAFF))) {
        throw new ForbiddenError();
    }
    const pair = [user.id, recipientId].sort((a, b) => a - b);
    const roomId = await knex.transaction(async (trx) => {
        await trx.raw("select pg_advisory_xact_lock(hashtext('message_room_pair'), hashtext(?))",
            [[businessId, ...pair].join(':')]);
        return await roomBetween(trx, user.id, recipientId, businessId)
            ?? await openRoom(trx, {title, description}, user.id, recipientId, businessId);
    });
    const room = await requireRow(tableName, roomId);
    const result = await withRelations([room], user, await viewerLevel(user, businessId));
    return {...result, data: result.data[0]};
}

async function getById(id, user) {
    const seat = toId(id) && await knex('room_users').where({room_id: toId(id), user_id: user.id}).first();
    if (!seat || !(await hasRole(user, seat.business_id, MEMBERS))) throw new NotFoundError('Could not find the room with given ID');
    const room = await requireRow(tableName, seat.room_id);
    await markAsRead(room.id, user);
    return {data: objectToEmber(room, emberModelName)};
}

async function markAsRead(roomId, user) {
    const [latest] = await latestMessages([roomId]);
    if (!latest) return;
    await knex('room_users').where({room_id: roomId, user_id: user.id})
        .where((q) => q.whereNull('last_seen_message_id').orWhere('last_seen_message_id', '<', latest.id))
        .update({last_seen_message_id: latest.id});
}

async function deleteById(id, user) {
    const room = await requireRow(tableName, id);
    if (room.user_id !== user.id) await requireRole(user, room.business_id, MANAGEMENT);
    await knex.transaction(async (trx) => {
        await trx(tableName).where({id: room.id}).forUpdate().first('id');
        await trx('room_users').del().where({room_id: room.id});
        await trx('messages').del().where({room_id: room.id});
        await trx(tableName).del().where({id: room.id});
    });
}

// How many rooms have a latest message that the person has not seen.
async function countUnread(userId, businessId) {
    const query = roomsOf(userId);
    if (businessId !== null && businessId !== undefined) query.where({'room_users.business_id': businessId});
    const rooms = await query;
    const lastSeen = new Map(rooms.map((room) => [room.id, room.last_seen_message_id]));
    const messages = await latestMessages([...lastSeen.keys()]);
    return messages.filter((message) => statusFor({id: userId}, message, lastSeen.get(message.room_id)) === UNREAD).length;
}

module.exports = {
    getAll,
    getById,
    create,
    deleteById,
    countUnread,
    statusFor,
};
