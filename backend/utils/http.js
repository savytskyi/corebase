// What every router shares: the error response and reading request bodies.
const {STATUS_CODES} = require('http');
const {redact, reportError} = require('./log');
const {AppError, ValidationError, ConflictError, NotFoundError, UnavailableError} = require('./errors');
const {validate} = require('./validation');

// unique_violation and exclusion_violation: two requests that were each fine on their own.
const DATABASE_CONFLICTS = ['23505', '23P01'];

// The error as the client may see it, or null for one that nobody expected.
function publicError(err) {
    if (err instanceof AppError) return err;
    if (DATABASE_CONFLICTS.includes(err?.code)) return new ConflictError('This conflicts with an existing record');
    // Stripe writes the messages of card errors for the cardholder, and no others.
    if (err?.type === 'StripeCardError') return new ValidationError(err.message);
    // The same request is still being answered: somebody pressed the button twice.
    if (err?.type?.startsWith('Stripe') && err.statusCode === 409) return new ConflictError('This is already being processed. Please try again');
    if (err?.type === 'StripeInvalidRequestError') return new ValidationError('The payment provider did not accept this request');
    if (['StripeConnectionError', 'StripeAPIError', 'StripeRateLimitError'].includes(err?.type)) {
        return new UnavailableError('The payment provider can not be reached. Please try again later.');
    }
    return null;
}

function respond(ctx, status, errors, code, details) {
    ctx.status = status;
    ctx.body = {status: 'error', error: errors.join('. '), errors, ...(code ? {code} : {}), ...details};
}

// The only place that turns an error into a response.
async function handleErrors(ctx, next) {
    try {
        await next();
    } catch (err) {
        const known = publicError(err);
        // Refusals are part of normal use; everything else needs somebody's attention.
        if (known === err && known.status < 500) {
            console.log(ctx.method, redact(ctx.path), err.status, redact(err.message));
        } else {
            reportError(`${ctx.method} ${redact(ctx.path)}`, err, ctx);
        }
        if (known?.retryAfter !== null && known?.retryAfter !== undefined) ctx.set('Retry-After', `${known.retryAfter}`);
        respond(ctx, known?.status ?? 500, known?.errors ?? ['Internal server error'], known?.reason, known?.details);
        return;
    }
    // The router and the authentication middleware answer 401, 404 and 405 in plain text.
    if (ctx.status >= 400 && (typeof ctx.body !== 'object' || ctx.body === null)) {
        respond(ctx, ctx.status, [STATUS_CODES[ctx.status] || 'Error']);
    }
}

// For koa-body: a body that can not be read. The parser's own message quotes the request.
function unreadableBody(err) {
    const status = err.httpCode || err.status || 400;
    if (status >= 500) throw err;
    throw new AppError(status === 413 ? 'The request is too large' : 'The request body can not be read', status);
}

// The allowlisted, validated `data.attributes` of a JSON:API request body.
function attributesOf(ctx, schema) {
    const attributes = ctx.request.body?.data?.attributes;
    if (!attributes || typeof attributes !== 'object') throw new ValidationError('The request has no data.attributes');
    return validate(schema, attributes);
}

// The value, unless there is none: then the answer is a 404.
function found(value) {
    if (value === null || value === undefined) throw new NotFoundError();
    return value;
}

module.exports = {handleErrors, unreadableBody, attributesOf, found};
