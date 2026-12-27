'use strict';
require('dotenv').config();
if (require.main === module) {
    require('./utils/fatal').handleFatalErrors();
    require('./utils/config_check').assertConfig();
}
const Koa = require('koa');
const helmet = require('koa-helmet');
const {koaBody} = require('koa-body');
const koaCors = require('@koa/cors');
const passport = require('koa-passport');
const {handleErrors, unreadableBody} = require('./utils/http');
const {logError} = require('./utils/log');
const {trustProxy} = require('./utils/request_ip');
const {allowedOrigin} = require('./utils/cors');

const app = new Koa();
trustProxy(app, process.env.TRUST_PROXY);

// Models and routes throw; this answers.
app.use(handleErrors);
// What goes wrong after that, such as a response that breaks off. Koa would print it as it is.
app.on('error', (err) => logError('Response failed', err));

app.use(helmet());

// Before anything that can fail, so that the web app may read the error too.
app.use(koaCors({origin: allowedOrigin}));

// Files are only read by the upload route, once it knows the sender.
app.use(koaBody({
    includeUnparsed: true,
    urlencoded: true,
    multipart: false,
    // Removing an account or a payout account takes the current password.
    parsedMethods: ['POST', 'PUT', 'PATCH', 'DELETE'],
    onError: unreadableBody,
}));
app.use((ctx, next) => {
    ctx.request.body = ctx.request.body ?? {};
    return next();
});

// Authentication (registers the passport strategies)
require('./controllers/users/auth');
app.use(passport.initialize());

const router = require('./routes/router');
app.use(router.routes());
app.use(router.allowedMethods());

// Only open the port when run directly, so tests can import the app.
if (require.main === module) {
    app.listen(process.env.PORT || 3000);
    require('./models/bookings/expiry').startExpiry();
    require('./models/notifications').startRecovery();
}

module.exports = app;
