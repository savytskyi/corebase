const {randomInt} = require('crypto');
const knex = require('../db');
const {OWNERS, MANAGEMENT, MEMBERS, hasRole, toId, requireRole, findRow, requireRow} = require('../../utils/authz');
const {ValidationError, ConflictError} = require('../../utils/errors');
const cardPayments = require('../../utils/card_payments');
const {businessView, userView, viewerLevel} = require('../../utils/visibility');
const {objectToEmber, arrayToEmber, setRelation, sideload, moveRelationsToIncluded} = require('../ember');
const {usersWithMemberships, businessIdsOf, addMembership} = require('../memberships');
const {addUserRelation} = require('../relations');
const {addStripeStatus, createStripeAccount, createSetupIntent} = require('./stripe_account');
const {generateEmbeddedScript} = require('./embed_script');
const tableName = 'businesses';
const emberModelName = 'business';

async function addAllBusinessRelations(emberObjects, viewer) {
    const ids = emberObjects.map((obj) => obj.id);
    const employees = await usersWithMemberships()
        .whereNull('users.deleted_at')
        .where({is_employee: true})
        .whereIn('user_businesses.business_id', ids);
    const venues = await knex('venues').whereIn('business_id', ids).whereNull('deleted_at');

    const result = {data: emberObjects, included: []};
    for (const obj of emberObjects) {
        obj.relationships = {};
        const staff = employees.filter((user) => user.business_id === obj.id);
        if (staff.length > 0) {
            const level = await viewerLevel(viewer, obj.id);
            sideload(result, obj, 'employees', arrayToEmber(staff.map((user) => userView(user, level)), 'user'));
        }
        const ownVenues = venues.filter((venue) => venue.business_id === obj.id);
        if (ownVenues.length > 0) sideload(result, obj, 'venues', arrayToEmber(ownVenues, 'venue'));
    }
    return result;
}

// The business with this URL handle, or those where the user works.
async function getAll(urlHandle, user) {
    const query = knex(tableName);
    if (urlHandle !== null && urlHandle !== undefined) query.where({url_handle: urlHandle});
    else query.whereIn('id', await businessIdsOf(user.id, ['is_owner', 'is_admin', 'is_manager', 'is_employee']));

    const visible = await Promise.all((await query).map((business) => businessView(business, user)));
    return addAllBusinessRelations(arrayToEmber(visible, emberModelName), user);
}

// What anybody may see.
async function getByIdMainData(id) {
    return businessView(await findRow(tableName, id), null);
}

// Null for people outside the business, as if there were none.
async function getById(id, user, includeModel) {
    const obj = await findRow(tableName, id);
    if (!obj || !(await hasRole(user, obj.id, MEMBERS))) return null;
    id = obj.id;
    if (await hasRole(user, id, MANAGEMENT)) await addStripeStatus(obj);

    const business = objectToEmber(await businessView(obj, user), emberModelName);
    const include = includeModel ?? [];
    for (const role of ['managers', 'employees']) {
        if (include.includes(role)) await addUserRelation(business, 'business_id', id, 'user_businesses', role, user);
    }
    if (include.includes('venues')) {
        const venues = await knex('venues').where({business_id: id}).whereNull('deleted_at');
        setRelation(business, 'venues', arrayToEmber(venues, 'venue'));
    }
    return moveRelationsToIncluded({data: business, included: []}, business);
}

const APP_COLORS = ['mobile_app_color_1', 'mobile_app_color_2', 'mobile_app_color_3', 'mobile_app_color_4'];
const DEFAULT_APP_COLOR = '#9bcfde';
const URL_HANDLE_PATTERN = /^[a-z0-9_-]+$/i;

function requireSupportedCurrency(code) {
    if (code && !cardPayments.supportsCurrency(code)) {
        throw new ValidationError('Choose a supported currency: AUD, CAD, CHF, EUR, GBP, NZD or USD');
    }
}

const currencyOf = (code) => code?.toLowerCase() || null;

async function requireCurrencyChange(trx, business, changes) {
    const codeChanged = changes.currency_code !== undefined
        && currencyOf(changes.currency_code) !== currencyOf(business.currency_code);
    const symbolChanged = changes.currency_symbol !== undefined
        && (changes.currency_symbol || '') !== (business.currency_symbol || '');
    if (!codeChanged && !symbolChanged) return;

    for (const table of ['services', 'bookings', 'transactions']) {
        if (await trx(table).where({business_id: business.id}).first('id')) {
            throw new ConflictError('Currency is locked after services or financial records are created. Use a new business for a different currency');
        }
    }
    if (codeChanged) requireSupportedCurrency(changes.currency_code);
}

async function create(attributes, user) {
    const now = new Date();
    const obj = {...attributes, user_id: user.id, created_at: now, updated_at: now};
    // The column is required but the signup form lets it be left empty.
    obj.industry = obj.industry || '';
    obj.is_cash_payments_available = obj.is_cash_payments_available ?? true;
    requireSupportedCurrency(obj.currency_code);
    if (!obj.is_cash_payments_available) {
        throw new ValidationError('Enable cash payments when creating a business. You can turn them off after connecting Stripe');
    }
    for (const color of APP_COLORS) obj[color] = obj[color] ?? DEFAULT_APP_COLOR;

    // A business is never left without its owner or its legal documents.
    return knex.transaction(async (trx) => {
        obj.url_handle = await generateUniqueUrlHandle(trx, obj.display_name);
        const [business] = await trx(tableName).insert(obj).returning('*');
        await addMembership({business_id: business.id, user_id: user.id, is_owner: true, is_admin: true}, trx);
        await trx('legal_documents').insert({
            created_at: new Date(),
            updated_at: new Date(),
            business_id: business.id,
            terms_of_service: '',
            privacy_policy: '',
            about_business: '',
        });
        return business;
    });
}

async function updateById(id, {url_handle, ...changes}, user) {
    const business = await requireRow(tableName, id);
    await requireRole(user, business.id, OWNERS);
    if (changes.is_cash_payments_available === null) delete changes.is_cash_payments_available;
    if (changes.is_cash_payments_available === false && business.is_cash_payments_available !== false) {
        await cardPayments.requireNewCharge({...business, currency_code: changes.currency_code ?? business.currency_code});
    }
    return knex.transaction(async (trx) => {
        const current = await trx(tableName).where({id: business.id}).forUpdate().first();
        if (url_handle !== null && url_handle !== undefined && url_handle !== current.url_handle) {
            if (!URL_HANDLE_PATTERN.test(url_handle)) {
                throw new ValidationError('The URL handle may only contain letters, numbers, dashes and underscores');
            }
            if (toId(url_handle)) throw new ValidationError('The URL handle must not be a numeric business ID');
            if (await trx(tableName).where({url_handle}).first('id')) {
                throw new ConflictError('Business with the same URL handle already exists. Please choose a new one');
            }
            changes.url_handle = url_handle;
        }
        await requireCurrencyChange(trx, current, changes);
        if (changes.is_cash_payments_available === false && current.is_cash_payments_available !== false
            && (business.is_cash_payments_available === false || business.stripe_account_id !== current.stripe_account_id
                || !cardPayments.supportsCurrency(changes.currency_code === undefined ? current.currency_code : changes.currency_code))) {
            throw new ConflictError('Payment settings changed. Reload the business and try again');
        }
        const [updated] = await trx(tableName).where({id: current.id}).update({...changes, updated_at: new Date()}).returning('*');
        return updated;
    });
}

const MAX_HANDLE_BASE = 100;

// The Latin letters and digits of the name, with a random suffix if that is taken. A name without
// letters of that kind, such as a Cyrillic or Chinese one, gets "business" and a suffix; so does a
// number, which would be read as the id of a business. Kept from then on, whatever the name becomes.
async function generateUniqueUrlHandle(trx, businessName) {
    // "é" is taken apart into "e" and its accent.
    const latin = businessName.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, MAX_HANDLE_BASE);
    const isUsable = /[a-z]/.test(latin) && !toId(latin);
    const base = isUsable ? latin : `business${latin && `-${latin}`}`;
    const withSuffix = () => `${base}-${randomInt(100, 1000000)}`;
    // One at a time per name, so that two new businesses do not both find it free.
    await trx.raw("SELECT pg_advisory_xact_lock(hashtext('url_handle'), hashtext(?))", [base]);
    let handle = isUsable ? base : withSuffix();
    while (await trx(tableName).where({url_handle: handle}).first('id')) handle = withSuffix();
    return handle;
}

module.exports = {
    getAll,
    getById,
    create,
    updateById,
    createStripeAccount,
    createSetupIntent,
    getByIdMainData,
    generateEmbeddedScript,
};
