const knex = require('../db');
const {MANAGEMENT, STAFF, MEMBERS, hasRole, requireRole, findRow, requireRow, requireRowRole} = require('../../utils/authz');
const {ForbiddenError, ValidationError} = require('../../utils/errors');
const {readableUser} = require('../users/directory');
const tableName = 'images';

// Pictures of businesses, venues, services and reviews are public. One that names only a
// person is for whoever may see that person.
async function visibleTo(viewer, images) {
    const isPersonal = (image) => image.user_id && !image.business_id && !image.venue_id && !image.service_id && !image.review_id;
    const people = new Map();
    for (const {user_id} of images.filter(isPersonal)) {
        if (!people.has(user_id)) people.set(user_id, Boolean(await readableUser(user_id, null, viewer)));
    }
    return images.filter((image) => !isPersonal(image) || people.get(image.user_id));
}

// `filter` holds the columns to match, such as {venue_id: 1}.
async function getAll(filter, viewer) {
    if (Object.keys(filter).length === 0) throw new ValidationError('Business id is required');
    return visibleTo(viewer, await knex(tableName).where(filter).orderBy('id'));
}

async function getById(id, viewer) {
    const image = await findRow(tableName, id);
    return image && (await visibleTo(viewer, [image]))[0];
}

// Every target named by the client must be one the caller may manage.
async function requireImageTargets(obj, user) {
    let targets = 0;
    if (obj.review_id) {
        // A review photo belongs to its author, and to the business that was reviewed.
        const review = await findRow('reviews', obj.review_id);
        if (!review || (review.customer_id !== user.id)
            || (obj.business_id && obj.business_id !== review.business_id)
            || obj.venue_id || obj.service_id || obj.user_id) {
            throw new ForbiddenError();
        }
        return;
    }
    if (obj.business_id) {
        targets++;
        // Staff may tag their own photo with the business; anything else is management's.
        const ownPhoto = obj.user_id === user.id && !obj.venue_id && !obj.service_id;
        await requireRole(user, obj.business_id, ownPhoto ? STAFF : MANAGEMENT);
    }
    for (const [key, table] of [['venue_id', 'venues'], ['service_id', 'services']]) {
        if (!obj[key]) continue;
        targets++;
        const row = await requireRowRole(user, table, obj[key], MANAGEMENT);
        if (obj.business_id && obj.business_id !== row.business_id) throw new ForbiddenError();
    }
    if (obj.user_id) {
        targets++;
        // Without a business it would show wherever else the person works, too.
        if (obj.user_id !== user.id && !(obj.business_id && await isStaffOf(obj.user_id, obj.business_id))) throw new ForbiddenError();
    }
    if (targets === 0) throw new ForbiddenError();
}

const isStaffOf = (userId, businessId) => hasRole({id: userId}, businessId, STAFF);

async function create(attributes, user) {
    await requireImageTargets(attributes, user);
    const now = new Date();
    const [image] = await knex(tableName)
        .insert({...attributes, uploader_id: user.id, created_at: now, updated_at: now}).returning('*');
    return image;
}

async function deleteById(id, user) {
    const image = await requireRow(tableName, id);
    let businessId = image.business_id;
    if (!businessId && image.venue_id) businessId = (await findRow('venues', image.venue_id))?.business_id;
    if (!businessId && image.service_id) businessId = (await findRow('services', image.service_id))?.business_id;
    // Whoever added it may remove it, unless they have left the business that shows it.
    const isUploader = image.uploader_id === user.id;
    if (!isUploader || businessId) await requireRole(user, businessId, isUploader ? MEMBERS : MANAGEMENT);
    await knex(tableName).del().where({id: image.id});
}

module.exports = {
    getAll,
    getById,
    create,
    deleteById
};
