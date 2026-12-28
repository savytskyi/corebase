'use strict';
// A throwaway PostgreSQL cluster and Redis server on localhost, for tests. Both live in
// a temp directory and are destroyed afterwards.
const {execFileSync, spawn, spawnSync} = require('child_process');
const {once} = require('events');
const Redis = require('ioredis');
const fs = require('fs');
const net = require('net');
const os = require('os');
const path = require('path');

function postgresDirectory() {
    if (process.env.PG_BIN) return process.env.PG_BIN;
    // Debian keeps server tools outside PATH. A client-only pg_config may
    // point to a directory without initdb, so also try Homebrew and PATH.
    const config = spawnSync('pg_config', ['--bindir'], {encoding: 'utf8'});
    const candidates = [config.stdout?.trim(), '/opt/homebrew/opt/postgresql@18/bin', '/usr/local/opt/postgresql@18/bin'];
    return candidates.find((dir) => dir && fs.existsSync(path.join(dir, 'initdb')) && fs.existsSync(path.join(dir, 'pg_ctl'))) || '';
}

const pgBin = postgresDirectory();
const redisBin = process.env.REDIS_SERVER_BIN || 'redis-server';

function freePort() {
    return new Promise((resolve, reject) => {
        const server = net.createServer();
        server.once('error', reject);
        server.listen(0, '127.0.0.1', () => {
            const {port} = server.address();
            server.close(() => resolve(port));
        });
    });
}

function startPostgres(command, args, log) {
    try {
        execFileSync(path.join(pgBin, command), args, {encoding: 'utf8', stdio: 'pipe'});
    } catch (error) {
        if (error.code === 'ENOENT') {
            throw new Error(`Cannot find ${command}. Set PG_BIN to the directory containing initdb and pg_ctl.`, {cause: error});
        }
        const output = [error.stdout, error.stderr, log && fs.existsSync(log) ? fs.readFileSync(log, 'utf8') : null];
        throw new Error(output.filter(Boolean).join('\n') || error.message, {cause: error});
    }
}

async function waitForRedis(child, port) {
    // Spawn errors (including a missing executable) reject before we try to connect.
    await once(child, 'spawn');
    const client = new Redis({host: '127.0.0.1', port, maxRetriesPerRequest: null});
    client.on('error', () => {}); // Connection refusals are expected until Redis listens.
    let timer;
    try {
        await Promise.race([
            client.ping(),
            once(child, 'exit').then(([code, signal]) => {
                throw new Error(`Redis exited during startup (${signal ?? code})`);
            }),
            new Promise((_, reject) => {
                timer = setTimeout(() => reject(new Error('Redis did not respond within 10 seconds')), 10000);
            }),
        ]);
    } finally {
        clearTimeout(timer);
        client.disconnect();
    }
}

// Calls run(env) while the services are up. `env` is all that the backend may see:
// nothing from the developer's shell (or a .env file) leaks in. It runs in production mode, as
// installations do, so that nothing passes that only development servers allow: a fixed phone code,
// text messages without a security check, pages of any port. See security/development.test.js.
async function withServices(run) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cb-sec-'));
    const data = path.join(dir, 'pg');
    let redis;
    try {
        const pgPort = await freePort();
        startPostgres('initdb', ['-D', data, '-U', 'postgres', '--auth=trust']);
        // The cluster is thrown away, so it need not survive a crash: no waiting for the disk.
        const fast = '-c fsync=off -c synchronous_commit=off -c full_page_writes=off';
        const log = path.join(dir, 'pg.log');
        startPostgres('pg_ctl', ['-D', data, '-w', '-l', log,
            '-o', `-p ${pgPort} -c listen_addresses=127.0.0.1 -c unix_socket_directories='' ${fast}`, 'start'], log);
        const redisPort = await freePort();
        redis = spawn(redisBin, ['--port', String(redisPort), '--bind', '127.0.0.1', '--save', '', '--appendonly', 'no', '--dir', dir], {stdio: ['ignore', 'ignore', 'inherit']});
        await waitForRedis(redis, redisPort);
        return await run({
            PATH: process.env.PATH,
            NODE_ENV: 'production',
            PUBLIC_URL: 'http://localhost:4200',
            DATABASE_HOST: '127.0.0.1',
            DATABASE_PORT: String(pgPort),
            DATABASE_USER: 'postgres',
            DATABASE_NAME: 'postgres',
            REDIS_HOST: '127.0.0.1',
            REDIS_PORT: String(redisPort),
        });
    } finally {
        if (redis?.pid && redis.exitCode === null && redis.signalCode === null) {
            const exited = once(redis, 'exit');
            redis.kill('SIGKILL');
            await exited;
        }
        spawnSync(path.join(pgBin, 'pg_ctl'), ['-D', data, '-m', 'immediate', 'stop'], {stdio: 'ignore'});
        fs.rmSync(dir, {recursive: true, force: true});
    }
}

module.exports = {withServices, freePort};
