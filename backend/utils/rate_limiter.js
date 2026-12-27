const INCREMENT_WITH_TTL_SCRIPT = `
local current = redis.call("INCR", KEYS[1])
if current == 1 then
  redis.call("EXPIRE", KEYS[1], ARGV[1])
end
local ttl = redis.call("TTL", KEYS[1])
return { current, ttl }
`;

const {AppError, UnavailableError} = require('./errors');
const {logError} = require('./log');

class RateLimitExceededError extends AppError {
    constructor(message, retryAfter) {
        super(message, 429);
        this.retryAfter = retryAfter;
    }
}

class RateLimitStoreError extends UnavailableError {
    constructor() {
        super('Verification is temporarily unavailable. Please try again later.');
    }
}

function getEnvInt(name, fallback) {
    const value = process.env[name];
    if (value === null || value === undefined || value === '') {
        return fallback;
    }

    const parsed = parseInt(value, 10);
    return Number.isNaN(parsed) ? fallback : parsed;
}

async function consumeRateLimit({key, limit, windowSeconds, message, redisClient}) {
    const redis = redisClient || require('./redis').getRedisClient();
    let result;
    try {
        result = await redis.eval(INCREMENT_WITH_TTL_SCRIPT, 1, key, windowSeconds);
    } catch (err) {
        logError('Rate limit store error', err);
        throw new RateLimitStoreError();
    }

    const count = parseInt(result[0], 10);
    const ttl = parseInt(result[1], 10);

    if (count > limit) {
        throw new RateLimitExceededError(message || 'Too many requests. Please try again later.', ttl > 0 ? ttl : windowSeconds);
    }

    return {
        count,
        remaining: Math.max(limit - count, 0),
        resetSeconds: ttl,
    };
}

async function consumeRateLimits(limits) {
    for (const limit of limits) {
        await consumeRateLimit(limit);
    }
}

module.exports = {
    RateLimitExceededError,
    RateLimitStoreError,
    consumeRateLimit,
    consumeRateLimits,
    getEnvInt,
};
