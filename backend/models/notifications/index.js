const {isValidEmail} = require('../../utils/validators');
const {sendPush} = require('../../utils/push');
const knex = require('../db');
const {MANAGEMENT, MEMBERS, hasRole, requireRole, requireRowRole, findRow} = require('../../utils/authz');
const {ValidationError} = require('../../utils/errors');
const {userView} = require('../../utils/visibility');
const tableName = 'notifications';
const emberModelName = 'notification';
const {objectToEmber, arrayToEmber, sideload} = require('../ember');
const {emailHTMLForNotification} = require('../../emails/templates');
const {sendEmail} = require('../../utils/mailer');
const {reportError} = require('../../utils/log');

// For a recipient: who else got it is the business's knowledge.
const withoutRecipients = ({user_ids, ...notification}) => notification;

// What the person has been sent.
async function getReceived(user, businessId) {
    await requireRole(user, businessId, MEMBERS);
    const notifications = await knex('notification_users')
        .select('notifications.*', 'notification_users.is_read')
        .where({'notification_users.user_id': user.id, 'notification_users.business_id': businessId})
        .join('notifications', 'notifications.id', 'notification_users.notification_id')
        .orderBy([{column: 'notifications.created_at', order: 'desc'}, {column: 'notifications.id', order: 'desc'}]);
    return notifications.map(withoutRecipients);
}

// What the business has sent.
async function getCreated(user, businessId) {
    await requireRole(user, businessId, MANAGEMENT);
    return knex(tableName).where({business_id: businessId}).orderBy([{column: 'created_at', order: 'desc'}, {column: 'id', order: 'desc'}]);
}

// For management, with who got it and how that went. For a recipient, who has now read it. Null
// for anybody else, as if there were none.
async function getById(id, user) {
    const notification = await findRow(tableName, id);
    if (!notification) return null;
    if (await hasRole(user, notification.business_id, MANAGEMENT)) {
        const deliveries = await knex('notification_users').where({notification_id: notification.id});
        const users = await knex('users').whereIn('id', deliveries.map((delivery) => delivery.user_id));
        const result = {data: objectToEmber(notification, emberModelName), included: []};
        sideload(result, result.data, 'users', arrayToEmber(users.map((row) => userView(row, 'staff')), 'user'));
        sideload(result, result.data, 'notification-users', arrayToEmber(deliveries, 'notification-user'));
        return result;
    }

    const read = await knex('notification_users').where({notification_id: notification.id, user_id: user.id})
        .update({is_read: true, is_received: true});
    return read ? {data: objectToEmber(withoutRecipients(notification), emberModelName), included: []} : null;
}

// Members of this business only: nobody else may be recorded or contacted by it.
async function recipientsOf(businessId, userIds) {
    const users = await knex('users').select('id', 'email', 'full_name')
        .whereNull('deleted_at')
        // One array, because a statement takes no more than 65,535 separate values.
        .whereRaw('id = any(?)', [userIds])
        .whereIn('id', knex('user_businesses').select('user_id').where({business_id: businessId, enabled: true}))
        .orderBy('id');
    const devices = await knex('device_tokens').select('user_id', 'token')
        .where({business_id: businessId}).whereNotNull('token')
        .whereRaw('user_id = any(?)', [users.map(({id}) => id)]);
    const tokens = new Map(users.map(({id}) => [id, []]));
    for (const {user_id, token} of devices) tokens.get(user_id).push(token);
    return users.map((user) => ({...user, tokens: tokens.get(user.id)}));
}

async function create(obj, user) {
    const businessId = obj.business_id;
    await requireRole(user, businessId, MANAGEMENT);
    // Clients from before this was refused set is_sms without a text, and never sent any.
    if (obj.is_sms === true && obj.sms_body?.trim()) {
        throw new ValidationError('Text messages (SMS) are not supported. Please use push notifications or email');
    }
    // A channel without text is not used.
    const isPush = obj.is_push === true && Boolean(obj.push_title && obj.push_message);
    const isEmail = obj.is_email === true && Boolean(obj.email_subject && obj.email_body);
    if (!isPush && !isEmail) throw new ValidationError('Please write a push notification or an email');
    const recipients = await recipientsOf(businessId, obj.user_ids);
    if (recipients.length === 0) {
        throw new ValidationError('Selected recipients can not receive any notifications');
    }

    // The notification and its recipients are recorded together.
    const notification = await knex.transaction(async (trx) => {
        const now = new Date();
        const [created] = await trx(tableName)
            .insert({
                created_at: now,
                updated_at: now,
                user_id: user.id,
                business_id: businessId,
                user_ids: JSON.stringify(recipients.map(({id}) => id)),
                push_title: obj.push_title,
                push_message: obj.push_message,
                email_subject: obj.email_subject,
                email_body: obj.email_body,
                is_push: isPush,
                is_email: isEmail,
                is_sms: false,
                push_success: 0,
                push_errors: 0,
                email_success: 0,
                email_errors: 0,
                sms_success: 0,
                sms_errors: 0,
            })
            .returning('*');
        await trx.batchInsert('notification_users', recipients.map(({id}) => ({
            user_id: id,
            business_id: businessId,
            created_at: now,
            updated_at: now,
            notification_id: created.id,
            status: 0,
            is_sent: false,
            is_received: false,
            is_failed: false,
            is_read: false,
        })), 1000);
        return created;
    });

    // Not awaited: thousands of emails take longer than a request may.
    deliver(notification, recipients).catch((err) => {
        reportError('Notification delivery failed', err);
    });
    return notification;
}

const DELIVERY_BATCH = 100; // people
const EMAILS_AT_ONCE = 10;
const DELIVERY_TIMEOUT_MS = 15 * 60 * 1000;
const RECOVERY_INTERVAL_MS = 60 * 1000;
const UNKNOWN = Symbol('provider outcome unknown');

async function recoverInterrupted(now = new Date()) {
    const cutoff = new Date(now.getTime() - DELIVERY_TIMEOUT_MS);
    return knex.transaction(async (trx) => {
        const activeCampaign = trx(tableName).select('id').where('updated_at', '>', cutoff)
            .whereRaw('notifications.id = notification_users.notification_id');
        const stale = await trx('notification_users').whereIn('delivery_state', ['pending', 'sending'])
            .where('updated_at', '<=', cutoff)
            .where((q) => q.where('delivery_state', 'sending').orWhereNotExists(activeCampaign))
            .orderBy('updated_at').limit(1000).forUpdate().skipLocked();
        const ids = (state) => stale.filter((row) => row.delivery_state === state).map((row) => row.id);
        await trx('notification_users').whereIn('id', ids('pending'))
            .update({delivery_state: 'interrupted', updated_at: now});
        await trx('notification_users').whereIn('id', ids('sending'))
            .update({delivery_state: 'uncertain', updated_at: now});
    });
}

function startRecovery() {
    const run = async () => {
        await recoverInterrupted().catch((err) => reportError('Notification recovery failed', err));
        setTimeout(run, RECOVERY_INTERVAL_MS).unref();
    };
    run();
}

// Sends the notification and records what became of it, batch by batch: whoever was not
// reached when the server stops is not recorded as reached.
async function deliver(notification, recipients) {
    const business = await findRow('businesses', notification.business_id);
    const pushed = new Set(); // a device or an address that people share gets one message
    const emailed = new Set();
    for (let i = 0; i < recipients.length; i += DELIVERY_BATCH) {
        const batch = recipients.slice(i, i + DELIVERY_BATCH);
        const started = await knex('notification_users').where({notification_id: notification.id, delivery_state: 'pending'})
            .whereIn('user_id', batch.map(({id}) => id))
            .update({delivery_state: 'sending', updated_at: new Date()}).returning('user_id');
        const active = new Set(started.map(({user_id}) => user_id));
        const people = batch.filter(({id}) => active.has(id));
        if (people.length === 0) continue;
        // For each person, the error of every attempt; null is a message that was accepted.
        const outcomes = new Map(people.map(({id}) => [id, []]));
        const push = notification.is_push ? await pushTo(notification, people, pushed, outcomes) : [];
        const email = notification.is_email ? await emailTo(notification, business, people, emailed, outcomes) : [];
        await recordDelivery(notification, outcomes, push, email);
    }
}

async function pushTo(notification, people, done, outcomes) {
    const owners = new Map();
    for (const {id, tokens} of people) {
        for (const token of tokens) {
            if (!done.has(token)) owners.set(token, id);
            done.add(token);
        }
    }
    if (owners.size === 0) return [];
    const results = await sendPush(notification.business_id, [...owners.keys()], notification.push_title, notification.push_message);
    for (const {token, error, uncertain} of results) outcomes.get(owners.get(token)).push(uncertain ? UNKNOWN : error);
    return results.map(({error, uncertain}) => uncertain ? UNKNOWN : error);
}

async function emailTo(notification, business, people, done, outcomes) {
    const errors = [];
    const addressed = people.filter(({email}) => {
        const isNew = isValidEmail(email) && !done.has(email.toLowerCase());
        if (isNew) done.add(email.toLowerCase());
        return isNew;
    });
    for (let i = 0; i < addressed.length; i += EMAILS_AT_ONCE) {
        await Promise.all(addressed.slice(i, i + EMAILS_AT_ONCE).map(async (person) => {
            const error = await emailError(notification, business, person);
            outcomes.get(person.id).push(error);
            errors.push(error);
        }));
    }
    return errors;
}

async function emailError(notification, business, person) {
    try {
        const sent = await sendEmail(emailHTMLForNotification(
            person.email,
            business.display_name,
            business.mobile_app_color_1,
            notification.email_subject,
            person.full_name,
            notification.email_body,
        ));
        return sent ? null : 'Email is not configured';
    } catch (err) {
        reportError('Notification email failed', err);
        const status = Number(err.status ?? err.statusCode);
        return status >= 400 && status < 500 && status !== 408 ? 'Email provider rejected the message' : UNKNOWN;
    }
}

// `push` and `email` have an entry per message: null, or its error.
async function recordDelivery(notification, outcomes, push, email) {
    const groups = new Map();
    for (const [userId, errors] of outcomes) {
        const result = errors.includes(null) ? null : errors.includes(UNKNOWN) ? UNKNOWN
            : (errors[0] ?? 'No device or email address to send to').slice(0, 255);
        groups.set(result, [...(groups.get(result) ?? []), userId]);
    }
    const accepted = (errors) => errors.filter((error) => error === null).length;
    await knex.transaction(async (trx) => {
        for (const [result, userIds] of groups) {
            const state = result === null ? 'accepted' : result === UNKNOWN ? 'uncertain' : 'failed';
            // A late definitive response can resolve an uncertainty recorded by recovery.
            await trx('notification_users').where({notification_id: notification.id}).whereIn('user_id', userIds)
                .whereIn('delivery_state', ['sending', 'uncertain'])
                .update({delivery_state: state, is_sent: state === 'accepted', is_failed: state === 'failed',
                    error: state === 'failed' ? result : null, updated_at: new Date()});
        }
        await trx(tableName).where({id: notification.id})
            .update({updated_at: new Date()})
            .increment({push_success: accepted(push), push_errors: push.filter((error) => typeof error === 'string').length,
                email_success: accepted(email), email_errors: email.filter((error) => typeof error === 'string').length});
    });
}

async function deleteById(id, user) {
    const row = await requireRowRole(user, tableName, id, MANAGEMENT);
    await knex.transaction(async (trx) => {
        await trx('notification_users').del().where({notification_id: row.id});
        await trx(tableName).del().where({id: row.id});
    });
}

async function countUnread(userId, businessId) {
    if (businessId === null || businessId === undefined) return 0;
    const {count} = await knex('notification_users').where({business_id: businessId, user_id: userId, is_read: false})
        .count('* as count').first();
    return Number(count);
}

module.exports = {
    recoverInterrupted,
    startRecovery,
    getReceived,
    getCreated,
    create,
    deleteById,
    countUnread,
    getById,
};
