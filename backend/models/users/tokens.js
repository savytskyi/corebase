const crypto = require('crypto');
const knex = require('../db');
const {loadUser} = require('./records');

const DEFAULT_TOKEN_TTL_SECONDS = 30 * 24 * 60 * 60;

// The token is an opaque random string; validity lives in the database. `created_at` is when
// the person signed in (see recent_sign_in.js).
async function createBearerToken(userId) {
    const configured = Number(process.env.TOKEN_TTL_SECONDS);
    const ttl = Number.isInteger(configured) && configured > 0 ? configured : DEFAULT_TOKEN_TTL_SECONDS;
    const token = crypto.randomBytes(32).toString('base64url');
    await knex('bearer_tokens').insert({user_id: userId, created_at: new Date(),
        valid_until: Math.floor(Date.now() / 1000) + ttl, token});
    return token;
}

// The signed-in user for a valid token, or null.
async function findByBearerToken(token) {
    const row = await knex('bearer_tokens').where({token}).first();
    if (!row || row.valid_until <= Math.floor(Date.now() / 1000)) return null;
    const user = await loadUser(row.user_id);
    return user && !user.deleted_at ? user : null;
}

async function removeBearerToken(token, userId) {
    await knex('bearer_tokens').del().where({token, user_id: parseInt(userId)});
}

module.exports = {createBearerToken, findByBearerToken, removeBearerToken};
