// What each kind of viewer may see of users and businesses. Allowlists for the
// public, so that new columns stay private until someone decides otherwise.
const {cardsAvailable} = require('./card_payments');
const {pick, rolesIn, MANAGEMENT} = require('./authz');

const CREDENTIAL_FIELDS = ['password', 'pending_password', 'one_time_email_password', 'one_time_email_password_created_at',
    'pending_email', 'email_conflict'];
const ACCOUNT_LINK_FIELDS = ['apple_id', 'google_id', 'facebook_id', 'firebase_id'];

const PUBLIC_USER_FIELDS = ['id', 'full_name', 'image_url', 'employee_short_description', 'employee_long_description',
    'business_id', 'user_id', 'enabled', 'is_owner', 'is_admin', 'is_manager', 'is_employee', 'is_customer'];
const MEMBER_USER_FIELDS = [...PUBLIC_USER_FIELDS, 'email', 'phone_number'];

const PUBLIC_BUSINESS_FIELDS = ['id', 'user_id', 'created_at', 'updated_at', 'display_name', 'url_handle', 'industry',
    'company_legal_name', 'website', 'country', 'state', 'city', 'zip', 'address1', 'address2', 'phone_number', 'email',
    'instagram_url', 'facebook_url', 'linkedin_url', 'tiktok_url', 'snapchat_url', 'image_url', 'currency_symbol',
    'currency_code', 'android_package_name', 'apple_merchant_id', 'google_merchant_id', 'mobile_app_color_1',
    'mobile_app_color_2', 'mobile_app_color_3', 'mobile_app_color_4', 'business_description',
    'is_cash_payments_available',
    // Needed by the booking clients; Stripe account ids are not credentials.
    'stripe_account_id', 'stripe_account_verified', 'is_card_payments_available'];

function without(obj, fields) {
    const copy = {...obj};
    for (const field of fields) delete copy[field];
    return copy;
}

// The user's own record: everything but credentials.
function ownUser(user) {
    return user ? without(user, CREDENTIAL_FIELDS) : user;
}

// level: 'staff' (works at the business), 'member' (its customer) or 'public'.
function userView(user, level) {
    if (!user) return user;
    if (level === 'staff') return without(user, [...CREDENTIAL_FIELDS, ...ACCOUNT_LINK_FIELDS]);
    return pick(user, level === 'member' ? MEMBER_USER_FIELDS : PUBLIC_USER_FIELDS);
}

async function viewerLevel(viewer, businessId) {
    if (!viewer) return 'public';
    const roles = await rolesIn(viewer.id, businessId);
    if (roles.size === 0) return 'public';
    return roles.size === 1 && roles.has('customer') ? 'member' : 'staff';
}

async function businessView(business, viewer) {
    if (!business) return business;
    const roles = viewer ? await rolesIn(viewer.id, business.id) : new Set();
    const result = {...business, is_card_payments_available: cardsAvailable(business)};
    if (MANAGEMENT.some((role) => roles.has(role))) return result;
    return pick(result, PUBLIC_BUSINESS_FIELDS);
}

module.exports = {CREDENTIAL_FIELDS, ownUser, userView, viewerLevel, businessView};
