// Error reporting, off without ROLLBAR_ACCESS_TOKEN. Use utils/log.js, which removes personal data.
const Rollbar = require('rollbar');

const enabled = Boolean(process.env.ROLLBAR_ACCESS_TOKEN);

const rollbar = new Rollbar({
    accessToken: process.env.ROLLBAR_ACCESS_TOKEN,
    enabled,
    // It would send errors as they are, and keep a broken process running: see fatal.js.
    captureUncaught: false,
    captureUnhandledRejections: false,
});

module.exports = {rollbar};
