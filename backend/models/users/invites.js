// Inviting staff, adding walk-in customers, and accepting invitations.
const knex = require('../db');
const {INVITE_DAYS, addMembership, openInvites} = require('../memberships');
const {addLinks} = require('../staff_links');
const {lockEmployees} = require('../bookings/scheduling');
const {OWNERS, MANAGEMENT, requireRole, findRow} = require('../../utils/authz');
const {ValidationError, ConflictError} = require('../../utils/errors');
const {userView} = require('../../utils/visibility');
const {isValidEmail, normalizeEmail} = require('../../utils/validators');
const {optionalPhoneNumber} = require('../../utils/phone_numbers');
const {requireStrongPassword, hashPassword} = require('../../utils/passwords');
const {emailHTMLForNewEmployeeOrManager} = require('../../emails/templates');
const {sendEmail} = require('../../utils/mailer');
const {logError} = require('../../utils/log');
const {brandName} = require('../../utils/brand');
const {getEmberAddress} = require('../../utils/host_address');
const {insertAccount, withStripeCustomer} = require('./create');
const {isProven, accountForEmail, lockIdentity, proveEmail, refuseTaken} = require('./identity');
const {accountByPassword} = require('./sign_in');

// The same answer whatever is wrong with an invitation.
const noInvite = () => new ValidationError('Invite does not exist or has expired');

async function requireNotYetMember(db, {email, phone_number}, businessId, invitedAsStaff) {
    const existing = await accountForEmail(email, db);
    const samePhone = phone_number ? await db('users').where({phone_number, deleted_at: null}).select('id') : [];
    const ids = [existing, ...samePhone].filter(Boolean).map((user) => user.id);
    // Somebody whose invitation has expired can be invited again.
    for (const known of [db('user_businesses'), openInvites(db)]) {
        if (await known.whereIn('user_id', ids).where({business_id: businessId}).first('id')) {
            throw new ConflictError('User with this email (or phone number) already exists in the current Business');
        }
    }
    if (!existing) return false;
    // People who sign in without a password are customers, and may only have customer accounts.
    if (isProven(existing) && !existing.password) throw new ConflictError('User with this email already exists');
    // Linking somebody's account as a customer would hand their profile to this business without consent.
    if (!invitedAsStaff) throw new ConflictError('User with this email already exists');
    return true;
}

// Managers and employees are linked to every venue; employees to every service too.
async function linkNewStaff(db, userId, businessId, isEmployee) {
    const link = async (source, table, row) => {
        const items = await db(source).where({business_id: businessId}).whereNull('deleted_at');
        // Somebody who worked here before may still have some of these links.
        await addLinks(db, table, items.map((item) => ({...row(item.id), business_id: businessId})));
    };
    await link('venues', 'user_venues', (id) => ({user_id: userId, venue_id: id}));
    if (isEmployee) await link('services', 'user_services', (id) => ({employee_id: userId, service_id: id}));
}

async function inviteUser({temp_business_id: businessId, is_owner, ...input}, inviter) {
    const email = normalizeEmail(input.email);
    const phoneNumber = optionalPhoneNumber(input.phone_number);
    if (!isValidEmail(email)) throw new ValidationError('Please enter a valid email address');

    await requireRole(inviter, businessId, MANAGEMENT);
    if (is_owner === true || input.is_admin === true || input.is_manager === true) {
        await requireRole(inviter, businessId, OWNERS);
    }
    const attributes = {...input, email, phone_number: phoneNumber};
    const isEmployee = attributes.is_employee === true;
    const isManager = attributes.is_manager === true;

    // The account, invitation and staff links are saved together or not at all.
    const {user, inviteCode, alreadyExisted} = await knex.transaction(async (trx) => {
        await lockIdentity(trx, email);
        const alreadyExisted = await requireNotYetMember(trx, attributes, businessId,
            attributes.is_admin === true || isManager || isEmployee);
        const account = await insertAccount(trx, attributes, businessId);
        if (isEmployee || isManager) await linkNewStaff(trx, account.user.id, businessId, isEmployee);
        return {...account, alreadyExisted};
    });
    const object = await withStripeCustomer(user, attributes, businessId);

    // Only employees and managers are emailed a code. Customers added while booking are not
    // signing in, and a code would expire before they did.
    if (isEmployee || isManager) {
        const business = await findRow('businesses', businessId);
        const url = `${getEmberAddress()}/invite/${businessId}/${object.email}/${inviteCode}`;
        try {
            await sendEmail(emailHTMLForNewEmployeeOrManager(object.email,
                business ? business.display_name : brandName(), object.full_name, inviter.full_name, url, INVITE_DAYS));
        } catch (err) {
            logError('Invitation email failed', err);
        }
    }

    return alreadyExisted
        ? {id: object.id, email: attributes.email, full_name: attributes.full_name}
        : userView(object, 'staff');
}

// Holding the code proves the invited mailbox: it was sent nowhere else.
async function lockInvite(db, inviteCode, businessId) {
    const where = {business_id: businessId, invite_code: inviteCode};
    const candidate = await openInvites(db).where(where).first('user_id');
    if (!candidate) throw noInvite();
    // Membership removal and scheduling use the same employee lock.
    await lockEmployees(db, [candidate.user_id]);
    const invite = await openInvites(db).where(where).forUpdate().first();
    const user = invite && await db('users').where({id: invite.user_id}).whereNull('deleted_at').first();
    if (!user) throw noInvite();
    return {invite, user};
}

async function consumeInvite(db, invite) {
    await addMembership(invite, db);
    await db('invites').del().where({id: invite.id});
}

// Accepting an invitation with an existing password. Null if the credentials are wrong.
async function acceptInvite(email, password, inviteCode, businessId) {
    const account = await accountByPassword(email, password);
    if (!account) return null;
    return refuseTaken(() => knex.transaction(async (trx) => {
        const {invite, user} = await lockInvite(trx, inviteCode, businessId);
        if (user.id !== account.id) throw noInvite();
        await consumeInvite(trx, invite);
        return user.is_email_verified ? user : proveEmail(trx, user, user.password);
    }));
}

// Accepting an invitation as somebody new: they also set up their account.
async function acceptInviteAndCreate({email, password, full_name, phone_number}, inviteCode, businessId) {
    requireStrongPassword(password, normalizeEmail(email));
    const hash = await hashPassword(password);
    const phone = optionalPhoneNumber(phone_number);
    return refuseTaken(() => knex.transaction(async (trx) => {
        const {invite, user} = await lockInvite(trx, inviteCode, businessId);
        if (normalizeEmail(user.email) !== normalizeEmail(email)) {
            throw noInvite();
        }
        // Never replace the data of an account that somebody already uses.
        if (isProven(user)) throw new ConflictError('User already exists');
        await consumeInvite(trx, invite);
        return proveEmail(trx, user, hash, {full_name: full_name || user.full_name, phone_number: phone || user.phone_number});
    }));
}

module.exports = {inviteUser, acceptInvite, acceptInviteAndCreate};
