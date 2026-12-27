const knex = require('../db');
const {MANAGEMENT, STAFF, hasRole, requireRole, findRow, requireRow, pick} = require('../../utils/authz');
const {ForbiddenError, ConflictError, NotFoundError} = require('../../utils/errors');
const {userView, viewerLevel} = require('../../utils/visibility');
const tableName = 'booking_items';
const emberModelName = 'booking_item';
const {objectToEmber, arrayToEmber, setRelation} = require('../ember');
const scheduling = require('../bookings/scheduling');
const {requireNoCancellation, requireSettleable, priceWithItemChange} = require('../bookings/payments');
const {bookingState, sendChangedBooking} = require('../bookings/emails');
const {finishChange} = require('../bookings/hold');

async function addAllBookingItemRelations(emberObjects, level = 'public') {
    const attributes = emberObjects.map((obj) => obj.attributes);
    const employees = await knex('users').whereIn('id', attributes.map((item) => item.employee_id));
    const services = await knex('services').whereIn('id', attributes.map((item) => item.service_id));

    for (const obj of emberObjects) {
        obj.relationships = {};
        const employee = employees.find(({id}) => id === obj.attributes.employee_id);
        if (employee) setRelation(obj, 'employee', objectToEmber(userView(employee, level), 'user'));
        const service = services.find(({id}) => id === obj.attributes.service_id);
        if (service) setRelation(obj, 'service', objectToEmber(service, 'service'));
    }
    return emberObjects;
}

// Visible to the business's staff and to the customer who made the booking.
async function requireBookingAccess(user, bookingId) {
    const booking = await requireRow('bookings', bookingId);
    if (booking.customer_id !== user.id) await requireRole(user, booking.business_id, STAFF);
    return booking;
}

async function getAll(user, bookingId) {
    const booking = await requireBookingAccess(user, bookingId);
    const allObjects = await knex(tableName).select('*').where({booking_id: booking.id});
    return addAllBookingItemRelations(arrayToEmber(allObjects, emberModelName), await viewerLevel(user, booking.business_id));
}

async function getById(id, user) {
    const obj = await findRow(tableName, id);
    if (!obj) return null;
    await requireBookingAccess(user, obj.booking_id);
    const level = await viewerLevel(user, obj.business_id);
    const result = await addAllBookingItemRelations([objectToEmber(obj, emberModelName)], level);
    return result[0];
}

const SCHEDULE_FIELDS = ['service_id', 'employee_id', 'duration_in_minutes', 'start_at', 'end_at'];

// A cancelled booking takes no new times.
function requireActive(booking) {
    if (!booking || booking.cancelled_at) throw new ConflictError('A cancelled booking can not be rescheduled');
    return booking;
}

// Fills in start, end and duration of an item from whichever of them the client changed.
function withTimes(item, changes) {
    return {...item, ...scheduling.itemTimes(item.start_at, item.duration_in_minutes, changes.end_at)};
}

const lastItem = () => new ConflictError('Cancel the booking to remove its last active service');
const mayNotRemove = () => new ForbiddenError('Only a manager can take a service off a booking');

// The price of the booking changes by as much as its items do, which keeps a price that was agreed
// with the customer. What has been paid can not change any more.
async function changePrice(trx, booking, difference) {
    if (difference === 0 || booking.cancelled_at) return;
    const changes = {amount_in_cents: priceWithItemChange(booking, difference)};
    await requireSettleable(trx, booking, changes, {itemPriceChanged: true});
    await trx('bookings').where({id: booking.id}).update({
        ...changes,
        updated_at: new Date(),
    });
}

// Runs `change` in a transaction and tells the employees about it. `change` resolves with
// whether it `changed` when, who or what, and with the `result`.
async function changeItems(bookingId, change) {
    const {before, after, result} = await scheduling.transaction(async (trx) => {
        // The booking first, as everywhere: its lock orders the changes of its items.
        const booking = await trx('bookings').where({id: bookingId}).forUpdate().first();
        if (!booking) throw new NotFoundError();
        requireNoCancellation(booking);
        const before = await bookingState(trx, bookingId);
        const {changed, result} = await change(trx, booking);
        const after = await bookingState(trx, bookingId);
        after.booking = await finishChange(trx, before.booking, after.booking);
        return {before, after: changed && after, result};
    });
    if (after) await sendChangedBooking(before, after);
    return result;
}

// Legacy items without a stored price use their current catalogue price.
const itemPrice = (item, services) => item.price_in_cents ?? services.get(item.service_id)?.price_in_cents ?? 0;
const legacyServiceIds = (items) => items.filter((item) => item?.price_in_cents === null).map((item) => item.service_id);

async function create({booking_id, ...input}, user) {
    const booking = await requireRow('bookings', booking_id);
    await requireRole(user, booking.business_id, STAFF);
    const obj = {...input};
    for (const key of ['end_at', 'duration_in_minutes']) {
        if (!obj[key]) delete obj[key]; // the usual duration of the service
    }
    await scheduling.requireItemTargets(obj, booking.business_id);

    return changeItems(booking.id, async (trx, current) => {
        requireActive(current);
        const {venue, services} = await scheduling.lockConfiguration(trx, current.business_id, current.venue_id, [obj]);
        const service = services.get(obj.service_id);
        const item = withTimes({
            duration_in_minutes: service?.duration_in_minutes,
            ...obj,
            booking_id: current.id,
            business_id: current.business_id,
            venue_id: current.venue_id,
        }, obj);
        await scheduling.assertBookable(trx, venue, [item]);
        const now = new Date();
        const price = service?.price_in_cents ?? 0;
        const [row] = await trx(tableName).insert({...item, price_in_cents: price, created_at: now, updated_at: now}).returning('*');
        await scheduling.syncBookingTimes(trx, current.id);
        await changePrice(trx, current, price);
        return {changed: true, result: row};
    });
}

// Whether the client actually changed when, who or what: clients resend every attribute.
function reschedules(obj, stored) {
    return SCHEDULE_FIELDS.some((key) => obj[key] !== undefined && (key.endsWith('_at')
        ? new Date(obj[key]).getTime() !== stored[key]?.getTime()
        : Number(obj[key]) !== stored[key]));
}

async function updateById(id, input, user) {
    const original = await requireRow(tableName, id);
    const booking = await requireBookingAccess(user, original.booking_id);
    const isStaff = await hasRole(user, booking.business_id, STAFF);
    const isManagement = await hasRole(user, booking.business_id, MANAGEMENT);
    const obj = pick(input, isStaff ? [...SCHEDULE_FIELDS, 'comments'] : ['comments']);
    for (const key of SCHEDULE_FIELDS) {
        if (obj[key] === null) delete obj[key];
    }
    await scheduling.requireItemTargets({
        service_id: obj.service_id === original.service_id ? null : obj.service_id,
        employee_id: obj.employee_id === original.employee_id ? null : obj.employee_id,
    }, booking.business_id);

    return changeItems(original.booking_id, async (trx, current) => {
        if (!isStaff && current.customer_id !== user.id) throw new ForbiddenError();
        const stored = await trx(tableName).where({id: original.id}).first();
        if (!stored) throw new NotFoundError();
        const changes = {...obj, updated_at: new Date()};
        let difference = 0;
        const changed = reschedules(obj, stored);
        if (changed) {
            requireActive(current);
            if (stored.cancelled_at) throw new ConflictError('A cancelled booking can not be rescheduled');
            // Only the values that differ count as changes.
            const differing = Object.fromEntries(SCHEDULE_FIELDS.filter((key) => obj[key] !== undefined
                && reschedules({[key]: obj[key]}, stored)).map((key) => [key, obj[key]]));
            const next = withTimes({...stored, ...differing}, differing);
            const {venue, services} = await scheduling.lockConfiguration(trx, current.business_id, current.venue_id, [next],
                legacyServiceIds([stored]));
            await scheduling.assertBookable(trx, venue, [next], {exceptItemIds: [stored.id]});
            const {employee_id, service_id, start_at, end_at, duration_in_minutes} = next;
            Object.assign(changes, {employee_id, service_id, start_at, end_at, duration_in_minutes,
                venue_id: current.venue_id, overlap_exempt: false});
            if (service_id !== stored.service_id) {
                if (!isManagement) throw mayNotRemove();
                changes.price_in_cents = services.get(service_id)?.price_in_cents ?? 0;
                difference = changes.price_in_cents - itemPrice(stored, services);
            }
        }
        const [row] = await trx(tableName).update(changes).where({id: stored.id}).returning('*');
        await scheduling.syncBookingTimes(trx, stored.booking_id);
        await changePrice(trx, current, difference);
        return {changed, result: row};
    });
}

// Makes a booking hold exactly the items of `inputs`, and returns by how much that changes its
// price. An input with the id of a stored item changes that item, one without an id is added,
// and stored items that are not named are removed. Without `mayRemove` every stored service has to
// stay. The booking must be locked.
async function replaceItems(trx, booking, inputs, {venueId, mayRemove}) {
    if (inputs.length === 0) throw lastItem();
    const stored = await trx(tableName).where({booking_id: booking.id}).whereNull('cancelled_at');
    const left = new Map(stored.map((item) => [item.id, item]));
    const kept = [];
    const updates = [];
    for (const {id, ...input} of inputs) {
        const before = left.get(id);
        if (id && !before) throw new ConflictError('The services of this booking have changed. Please reload it and try again');
        left.delete(id);
        // Another service in its place takes the first one off, too.
        if (before && input.service_id !== before.service_id && !mayRemove) throw mayNotRemove();
        const same = before && venueId === before.venue_id && input.service_id === before.service_id
            && input.employee_id === before.employee_id && input.start_at.getTime() === before.start_at.getTime()
            && (input.end_at ? input.end_at.getTime() === before.end_at.getTime()
                : !input.duration_in_minutes || input.duration_in_minutes === before.duration_in_minutes);
        const comments = input.comments === undefined ? before?.comments : input.comments;
        if (same) {
            kept.push({id, comments});
            continue;
        }
        updates.push({id, input: {...input, comments}, before});
    }
    if (left.size > 0 && !mayRemove) throw mayNotRemove();
    for (const {id, comments} of kept) await trx(tableName).where({id}).update({comments});
    if (updates.length === 0 && left.size === 0) return 0;
    requireActive(booking);

    const historicalIds = legacyServiceIds([...left.values(), ...updates.map(({before}) => before)]);
    const {venue, services} = updates.length > 0
        ? await scheduling.lockConfiguration(trx, booking.business_id, venueId, updates.map(({input}) => input), historicalIds)
        : {services: await scheduling.lockServices(trx, booking.business_id, historicalIds)};
    let difference = -[...left.values()].reduce((total, item) => total + itemPrice(item, services), 0);
    const written = updates.map(({id, input, before}) => {
        const service = services.get(input.service_id);
        const item = withTimes({...input, duration_in_minutes: input.duration_in_minutes || service?.duration_in_minutes},
            {end_at: input.end_at ?? undefined});
        const isPriced = before?.service_id === input.service_id;
        const price = isPriced ? before.price_in_cents : service?.price_in_cents ?? 0;
        if (!isPriced) difference += price - (before ? itemPrice(before, services) : 0);
        return {id, row: {...item, venue_id: venueId, price_in_cents: price, overlap_exempt: false}};
    });
    if (written.length > 0) {
        await scheduling.assertBookable(trx, venue, written.map(({row}) => row),
            {exceptItemIds: [...left.keys(), ...written.flatMap(({id}) => id ?? [])]});
    }
    // Items may overlap each other until all are written.
    await trx.raw('set constraints booking_items_no_overlap deferred');
    await trx(tableName).del().whereIn('id', [...left.keys()]);
    const now = new Date();
    for (const {id, row} of written) {
        if (id) await trx(tableName).where({id}).update({...row, updated_at: now});
        else await trx(tableName).insert({...row, booking_id: booking.id, business_id: booking.business_id, created_at: now, updated_at: now});
    }
    await scheduling.syncBookingTimes(trx, booking.id);
    return difference;
}

async function deleteById(id, user) {
    const original = await requireRow(tableName, id);
    await requireRole(user, original.business_id, MANAGEMENT);
    await changeItems(original.booking_id, async (trx, booking) => {
        // Two requests may remove it at once; its price comes off once.
        const removed = await trx(tableName).where({id: original.id}).first();
        if (!removed) return {};
        if (!booking.cancelled_at && !removed.cancelled_at
            && !(await trx(tableName).where({booking_id: booking.id}).whereNull('cancelled_at')
                .whereNot({id: removed.id}).first('id'))) {
            throw lastItem();
        }
        const services = await scheduling.lockServices(trx, booking.business_id, legacyServiceIds([removed]));
        await trx(tableName).where({id: removed.id}).del();
        await scheduling.syncBookingTimes(trx, booking.id);
        if (removed.cancelled_at) return {};
        await changePrice(trx, booking, -itemPrice(removed, services));
        return {changed: true};
    });
}

module.exports = {
    getAll,
    getById,
    create,
    updateById,
    deleteById,
    addAllBookingItemRelations,
    replaceItems,
};
