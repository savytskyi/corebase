// Loading one user with the roles they hold.
const knex = require('../db');
const {ROLE_FLAGS, usersWithMemberships} = require('../memberships');
const {findRow} = require('../../utils/authz');
const {NotFoundError} = require('../../utils/errors');

// Rows of the same user (one per membership) collapsed into one holding every role.
function mergeRoles(rows) {
    const merged = new Map();
    for (const row of rows) {
        const earlier = merged.get(row.id);
        if (!earlier) {
            merged.set(row.id, row);
            continue;
        }
        for (const flag of ROLE_FLAGS) {
            row[flag] = earlier[flag] === true || row[flag] === true;
        }
        merged.set(row.id, row);
    }
    return [...merged.values()];
}

// The user with the roles held in the business (or in any, if none is given), and the
// Stripe customer id. Null if there is no such user or membership.
async function loadUser(id, businessId) {
    const scoped = businessId !== null && businessId !== undefined;
    const rows = await usersWithMemberships().where((query) => {
        query.where({'users.id': id});
        if (scoped) query.andWhere({'user_businesses.business_id': businessId});
    });
    if (rows.length === 0) return null;
    const [user] = mergeRoles(rows);
    const stripeCustomer = await knex('stripe_customers')
        .where({user_id: id, ...(scoped ? {business_id: businessId} : {})})
        .first();
    if (stripeCustomer) user.stripe_customer_id = stripeCustomer.stripe_customer_id;
    return user;
}

// The id of the business a sign-in request names, by id or by URL handle; null if it names none.
async function requestedBusinessId(businessId, urlHandle) {
    if (!businessId && !urlHandle) return null;
    const business = businessId ? await findRow('businesses', businessId) : await knex('businesses').where({url_handle: urlHandle}).first();
    if (!business) throw new NotFoundError('Business not found: please check if the login URL is correct.');
    return business.id;
}

module.exports = {mergeRoles, loadUser, requestedBusinessId};
