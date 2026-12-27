// How the person making a request can show that it is them (models/users/recent_sign_in.js).
const {limitAttempts} = require('./limits');

const bearerToken = (ctx) => ctx.headers.authorization?.match(/^Bearer (.+)$/i)?.[1];

// `password` is the current one, if it was typed.
const proofOf = (ctx, password) => ({token: bearerToken(ctx), password,
    beforeGuess: () => limitAttempts(ctx, 'current-password', String(ctx.state.user.id))});

module.exports = {bearerToken, proofOf};
