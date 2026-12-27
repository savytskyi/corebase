const assert = require('assert/strict');
const {
    RateLimitExceededError,
    RateLimitStoreError,
    consumeRateLimit,
    getEnvInt,
} = require('../utils/rate_limiter');

async function assertRejectsWith(fn, ErrorClass) {
    try {
        await fn();
    } catch (err) {
        assert.ok(err instanceof ErrorClass);
        return err;
    }

    assert.fail(`Expected ${ErrorClass.name} to be thrown`);
}

async function testAllowsRequestUnderLimit() {
    const result = await consumeRateLimit({
        key: 'phone:send:ip:127.0.0.1',
        limit: 3,
        windowSeconds: 60,
        redisClient: {
            eval(script, keyCount, key, windowSeconds) {
                assert.ok(script.includes('INCR'));
                assert.equal(keyCount, 1);
                assert.equal(key, 'phone:send:ip:127.0.0.1');
                assert.equal(windowSeconds, 60);
                return [2, 40];
            },
        },
    });

    assert.deepEqual(result, {
        count: 2,
        remaining: 1,
        resetSeconds: 40,
    });
}

async function testBlocksRequestOverLimit() {
    const err = await assertRejectsWith(
        () => consumeRateLimit({
            key: 'phone:send:number:%2B14155552671',
            limit: 3,
            windowSeconds: 60,
            message: 'Blocked',
            redisClient: {
                eval() {
                    return [4, 20];
                },
            },
        }),
        RateLimitExceededError
    );

    assert.equal(err.status, 429);
    assert.equal(err.retryAfter, 20);
    assert.equal(err.message, 'Blocked');
}

async function testMasksRedisFailure() {
    const originalLog = console.log;
    console.log = () => {};
    try {
        const err = await assertRejectsWith(
            () => consumeRateLimit({
                key: 'phone:send:ip:127.0.0.1',
                limit: 3,
                windowSeconds: 60,
                redisClient: {
                    eval() {
                        throw new Error('ECONNREFUSED 127.0.0.1:6379');
                    },
                },
            }),
            RateLimitStoreError
        );

        assert.equal(err.status, 503);
        assert.equal(err.message, 'Verification is temporarily unavailable. Please try again later.');
    } finally {
        console.log = originalLog;
    }
}

function testEnvIntParsing() {
    const oldValue = process.env.TEST_RATE_LIMIT_VALUE;

    process.env.TEST_RATE_LIMIT_VALUE = '42';
    assert.equal(getEnvInt('TEST_RATE_LIMIT_VALUE', 7), 42);

    process.env.TEST_RATE_LIMIT_VALUE = 'not-a-number';
    assert.equal(getEnvInt('TEST_RATE_LIMIT_VALUE', 7), 7);

    delete process.env.TEST_RATE_LIMIT_VALUE;
    assert.equal(getEnvInt('TEST_RATE_LIMIT_VALUE', 7), 7);

    if (oldValue !== undefined) {
        process.env.TEST_RATE_LIMIT_VALUE = oldValue;
    }
}

async function run() {
    await testAllowsRequestUnderLimit();
    await testBlocksRequestOverLimit();
    await testMasksRedisFailure();
    testEnvIntParsing();
}

run().catch((err) => {
    console.error(err);
    process.exit(1);
});
