// What an unexpected error leaves behind: enough to find the problem, but no personal data,
// credentials or tokens. Provider and database errors carry whole requests and rows, so
// never log or report an error object itself.
const {rollbar} = require('./rollbar');

const RULES = [
    [/\b([a-z][\w+.-]*:\/\/)[^\s/:"'<>]*:[^\s"'<>]*@/gi, '$1[secret]@'], // user:password@host
    [/(https?:\/\/[^\s?"'<>]+)\?[^\s"'<>]*/g, '$1?[query]'],
    [/[^\s"'<>()[\]=,:;/]+@[^\s"'<>()[\]=,:;/]+\.[a-z]{2,}/gi, '[email]'],
    [/\b(Bearer|Basic)\s+[\w.~+/=-]+/gi, '$1 [secret]'],
    [/\b([sr]k|whsec)_\w+/g, '[secret]'], // Stripe
    [/((?:password|passwd|secret|token|api_?key)["']?\s?[=:]\s?["']?)[^\s"'&,;})]+/gi, '$1[secret]'],
    [/\$2[aby]?\$\d\d\$[./\w]{53}/g, '[secret]'],
    [/\b[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\b/gi, '[secret]'], // invitation codes
    [/[\w-]{40,}/g, '[secret]'],
    [/\+\d[\d ()-]{6,}\d/g, '[phone]'],
];
const redact = (text) => RULES.reduce((result, [pattern, replacement]) => result.replace(pattern, replacement), String(text));

const frames = (err) => redact(String(err.stack ?? '').split('\n').filter((line) => /^\s+at /.test(line)).join('\n'));

// A new error with the message, code and place of the given one, and nothing else of it.
// (`detail` of a database error is left out: it quotes the row.)
function safeError(err) {
    if (!(err instanceof Error)) return Object.assign(new Error(redact(err)), {stack: redact(err)});
    const about = ['code', 'type', 'status', 'constraint'].filter((key) => ['string', 'number'].includes(typeof err[key]))
        .map((key) => `${key}=${redact(err[key])}`).join(' ');
    const cause = err.cause instanceof Error ? ` (${err.cause.name}: ${redact(err.cause.message)})` : '';
    const safe = new Error(`${redact(err.message)}${cause}${about && ` [${about}]`}`);
    safe.name = redact(err.name);
    safe.stack = `${safe.name}: ${safe.message}\n${frames(err)}`;
    return safe;
}

// `what` says what was being done, without naming anybody.
function logError(what, err) {
    console.log(`${what}:`, safeError(err).stack);
}

// Logs an error that needs somebody's attention, and tells the error reporting service, if there
// is one. `ctx` is the request, if any.
function reportError(what, err, ctx) {
    logError(what, err);
    const context = ctx ? [{request_method: ctx.method, request_path: redact(ctx.path), user_id: ctx.state?.user?.id ?? null}] : [];
    rollbar.error(safeError(err), ...context);
}

module.exports = {redact, logError, reportError};
