const passport = require('koa-passport');
const BearerStrategy = require('passport-http-bearer').Strategy;
const AnonymousStrategy = require('passport-anonymous').Strategy;
const {findByBearerToken} = require('../../models/users/tokens');

passport.use(new AnonymousStrategy());
passport.use(new BearerStrategy({}, async (token, done) => {
    try {
        const user = await findByBearerToken(token);
        if (!user) return done(null, false);
        // No business is known yet, so whichever Stripe customer id was loaded would be arbitrary.
        delete user.stripe_customer_id;
        return done(null, user);
    } catch (err) {
        return done(err);
    }
}));

const authRouteMiddleware = passport.authenticate('bearer', {session: false});
const openRouteMiddleware = passport.authenticate(['bearer', 'anonymous'], {session: false});

module.exports = {
    authRouteMiddleware,
    openRouteMiddleware,
};
