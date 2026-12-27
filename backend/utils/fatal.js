// The end of a process. Node.js prints an error that nobody caught with everything attached to it:
// rows, requests, credentials. The error reporting library would send the same.
const {reportError} = require('./log');
const {rollbar} = require('./rollbar');

const REPORT_MS = 2000; // for the report to be sent
let isEnding = false;

function endWith(what, err) {
    if (isEnding) return;
    isEnding = true;
    process.exitCode = 1;
    const end = () => process.exit(1);
    setTimeout(end, REPORT_MS);
    reportError(what, err);
    rollbar.wait(end);
}

// For entry points only, before they load anything that can fail.
function handleFatalErrors() {
    process.on('uncaughtException', (err) => endWith('Uncaught exception', err));
    process.on('unhandledRejection', (reason) => endWith('Unhandled rejection', reason));
}

module.exports = {handleFatalErrors, endWith};
