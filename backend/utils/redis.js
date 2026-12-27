const Redis = require('ioredis');
const {logError} = require('./log');

const options = {connectTimeout: 5000, maxRetriesPerRequest: 1};

function createRedisClient() {
    if (process.env.REDIS_URL) return new Redis(process.env.REDIS_URL, options);
    return new Redis({
        host: process.env.REDIS_HOST || '127.0.0.1',
        port: parseInt(process.env.REDIS_PORT || '6379', 10),
        password: process.env.REDIS_PASSWORD || undefined,
        ...options,
    });
}

let client;

function getRedisClient() {
    if (!client) {
        client = createRedisClient();
        client.on('error', (err) => logError('Redis error', err));
    }
    return client;
}

module.exports = {getRedisClient};
