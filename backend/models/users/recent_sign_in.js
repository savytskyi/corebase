// Changing how an account is entered needs more than a session, which may be weeks old or
// stolen: a sign-in a moment ago, or the current password. Whoever has no password, or forgot
// it, signs in again with a code.
const knex = require('../db');
const {ForbiddenError} = require('../../utils/errors');
const {passwordMatches} = require('../../utils/passwords');

const RECENT_MS = 15 * 60 * 1000;

// `proof`: the `token` of the session, the `password` that was typed, if any, and
// `beforeGuess`, which limits how often one may be tried.
async function requireRecentSignIn(user, {token, password, beforeGuess}) {
    // Every way to sign in issues a token of its own.
    const session = token && await knex('bearer_tokens').where({token, user_id: user.id}).first('created_at');
    if (session?.created_at && Date.now() - session.created_at.getTime() < RECENT_MS) return;
    if (password && user.password) {
        await beforeGuess();
        if (await passwordMatches(password, user.password)) return;
        throw new ForbiddenError('The current password is not correct', 'current_password_required');
    }
    if (user.password) {
        throw new ForbiddenError('For your security, please enter your current password or sign in again to make this change',
            'current_password_required');
    }
    throw new ForbiddenError('For your security, please sign in again to make this change', 'sign_in_required');
}

module.exports = {requireRecentSignIn};
