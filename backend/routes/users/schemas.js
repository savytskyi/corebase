// What the user routes accept.
const moment = require('moment');
const {z, id, optionalId, integer, string, text, filled, relationships} = require('../../utils/validation');
const {pageFields} = require('../../utils/pagination');

const flag = z.boolean().nullish();
const password = string(1000);
// Typed by a person: apps may send it as a number.
const code = z.preprocess((value) => (typeof value === 'number' ? String(value) : value), string());
// The business a customer signs in to, by id or by the handle in its address.
const business = {business_id: optionalId, business_url_handle: string().nullish()};
const token = text().max(8192).nullish();
// Asked of somebody who signed in a while ago (models/users/recent_sign_in.js).
const current_password = password.nullish();
const account = {full_name: string().nullish(), phone_number: string().nullish(), email: string(), password};

const invitation = {business_id: id, invite_code: filled()};

const social = z.object({business_id: optionalId, user: z.object({full_name: string().nullish()}).nullish()});

module.exports = {
    signup: z.object(account),
    inviteSignup: z.object({...account, ...invitation}),
    inviteLogin: z.object({email: string(), password, ...invitation}),
    login: z.object({username: string(), password}),

    phoneNumber: z.object({phone_number: string(), current_password}),
    phoneCode: z.object({phone_number: string(), verification_code: code, ...business, current_password,
        request_new_token: z.union([z.boolean(), z.enum(['true', 'false'])]).nullish()}),
    emailAddress: z.object({email: string(), ...business, current_password}),
    // With the password chosen at signup, if this is what the code confirms.
    emailCode: z.object({email: string(), one_time_password: code, ...business, password: password.nullish()}),
    // A missing credential is refused by the provider check, like a wrong one.
    facebook: social.extend({facebook_access_token: token}),
    google: social.extend({google_auth_headers: z.object({Authorization: token, authorization: token}).nullish()}),
    apple: social.extend({apple_id_token: token}),

    customerObject: z.object({business_id: id}),
    logout: z.object({device_token: text().nullish()}),

    // What a manager may type about a person they add. Never a password, verification flags or global roles.
    invite: z.object({
        temp_business_id: id,
        full_name: string().nullish(), email: string(), phone_number: string().nullish(), image_url: string().nullish(),
        gender: integer(1, 3).nullish(),
        birthdate: string().refine((date) => moment(date.slice(0, 10), 'YYYY-MM-DD', true).isValid(), 'must be a valid date').nullish(),
        employee_short_description: text().nullish(), employee_long_description: text().nullish(),
        is_owner: flag, is_admin: flag, is_manager: flag, is_employee: flag, is_customer: flag,
    }),
    // Roles and verification flags can not be changed here.
    profile: z.object({
        full_name: string().nullish(), phone_number: string().nullish(), email: string().nullish(),
        password: password.nullish(), current_password, image_url: string().nullish(),
        temp_business_id: optionalId,
    }),
    relationships,
    businessReference: z.object({business_id: optionalId}),
    removal: z.object({business_id: optionalId, current_password}),
    list: z.object({business_id: id.optional(), venue_id: id.optional(), service_id: id.optional(),
        search: string().optional(), ...pageFields}),
};
