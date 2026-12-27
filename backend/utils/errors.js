// Errors whose message is written for the person making the request. Anything else that is
// thrown is unexpected: it is logged and answered as a 500 without its message (utils/http.js).
class AppError extends Error {
    constructor(message, status) {
        super(message);
        this.name = new.target.name;
        this.status = status;
        this.errors = [message];
    }
}

// The request itself is wrong. `problems` lists every one of them.
class ValidationError extends AppError {
    constructor(...problems) {
        super(problems.join('. '), 400);
        this.errors = problems;
    }
}

// Nobody is signed in. The clients end the session on a 401, so wrong credentials and
// missing permissions must never use it.
class UnauthorizedError extends AppError {
    constructor(message = 'Please sign in') {
        super(message, 401);
    }
}

// `reason` tells clients what they can do about it, where there is something.
class ForbiddenError extends AppError {
    constructor(message = 'Not enough permissions', reason = undefined) {
        super(message, 403);
        this.reason = reason;
    }
}

class NotFoundError extends AppError {
    constructor(message = 'Object not found') {
        super(message, 404);
    }
}

// The request is fine, but not in the current state of the data.
class ConflictError extends AppError {
    constructor(message) {
        super(message, 409);
    }
}

// A feature that is not configured, or a service behind it that does not answer.
class UnavailableError extends AppError {
    constructor(message) {
        super(message, 503);
    }
}

module.exports = {AppError, ValidationError, UnauthorizedError, ForbiddenError, NotFoundError, ConflictError, UnavailableError};
