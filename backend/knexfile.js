const fs = require('fs');
require('dotenv').config();

const databaseName = process.env.DATABASE_NAME || process.env.PGDATABASE;
const databaseUrl = process.env.DATABASE_URL;
const databaseHost = process.env.DATABASE_HOST || process.env.PGHOST;
const databasePort = process.env.DATABASE_PORT || process.env.PGPORT;

function numberFromEnv(name, fallback) {
    const value = Number(process.env[name]);
    return Number.isFinite(value) ? value : fallback;
}

function parsedUrl(value) {
    try {
        return value ? new URL(value) : null;
    } catch {
        return null;
    }
}

function databaseUrlHost() {
    const url = parsedUrl(databaseUrl);
    return url ? url.hostname : undefined;
}

function urlParameter(name) {
    const url = parsedUrl(databaseUrl);
    return url ? url.searchParams.get(name) : undefined;
}

// The driver lets TLS parameters in a connection string override the `ssl` option, so
// they are taken out here and applied by sslConfig().
const URL_SSL_PARAMETERS = ['ssl', 'sslmode', 'sslrootcert', 'sslcert', 'sslkey'];

function connectionStringWithoutSsl() {
    const url = parsedUrl(databaseUrl);

    if (!url || !URL_SSL_PARAMETERS.some((name) => url.searchParams.has(name))) {
        return databaseUrl;
    }

    URL_SSL_PARAMETERS.forEach((name) => url.searchParams.delete(name));
    return url.toString();
}

function readCertificate(name, path) {
    try {
        return fs.readFileSync(path, 'utf8');
    } catch (err) {
        throw new Error(`${name} can not be read: ${err.message}`, {cause: err});
    }
}

function isPrivateIpv4(host) {
    const match = host.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/);

    if (!match) {
        return false;
    }

    const first = Number(match[1]);
    const second = Number(match[2]);

    return first === 10 || first === 127 || (first === 172 && second >= 16 && second <= 31) || (first === 192 && second === 168) || (first === 169 && second === 254);
}

function isLocalDatabaseHost(host) {
    if (!host) {
        return true;
    }

    const normalized = host.toLowerCase();

    return normalized === 'localhost'
        || normalized === '0.0.0.0'
        || normalized === '::1'
        || normalized === '[::1]'
        || normalized.endsWith('.local')
        || (!normalized.includes('.') && !normalized.includes(':'))
        || isPrivateIpv4(normalized);
}

// TLS with the server's certificate checked against the system's authorities, or against
// DATABASE_SSL_CA. Only the explicit mode `no-verify` accepts any certificate.
function verifiedSsl(sslMode) {
    if (sslMode === 'no-verify') {
        return { rejectUnauthorized: false };
    }

    const ssl = { rejectUnauthorized: true };
    const files = {
        ca: ['DATABASE_SSL_CA', process.env.DATABASE_SSL_CA || process.env.PGSSLROOTCERT || urlParameter('sslrootcert')],
        cert: ['sslcert', urlParameter('sslcert')],
        key: ['sslkey', urlParameter('sslkey')]
    };

    for (const [option, [name, path]] of Object.entries(files)) {
        if (path && path !== 'system') {
            ssl[option] = readCertificate(name, path);
        }
    }

    if (sslMode === 'verify-ca') {
        ssl.checkServerIdentity = () => undefined;
    }

    return ssl;
}

function sslConfig() {
    const databaseSsl = (process.env.DATABASE_SSL || '').toLowerCase();
    const sslMode = (process.env.PGSSLMODE || urlParameter('sslmode') || '').toLowerCase();

    if (['false', '0', 'no'].includes(databaseSsl)) {
        return false;
    }

    if (['true', '1', 'yes'].includes(databaseSsl)) {
        return verifiedSsl(sslMode);
    }

    if (sslMode === 'disable') {
        return false;
    }

    if (['require', 'verify-ca', 'verify-full', 'no-verify'].includes(sslMode) || ['true', '1'].includes(urlParameter('ssl'))) {
        return verifiedSsl(sslMode);
    }

    return isLocalDatabaseHost(databaseUrlHost() || databaseHost) ? false : verifiedSsl(sslMode);
}

function connectionConfig({ useSsl = false } = {}) {
    const connectionTimeoutMillis = numberFromEnv('DATABASE_CONNECTION_TIMEOUT_MS', 15000);
    const resolvedSsl = useSsl ? sslConfig() : undefined;

    if (databaseUrl) {
        return {
            connectionString: useSsl ? connectionStringWithoutSsl() : databaseUrl,
            connectionTimeoutMillis,
            ...(resolvedSsl !== undefined ? { ssl: resolvedSsl } : {})
        };
    }

    return {
        host: databaseHost,
        database: databaseName,
        user: process.env.DATABASE_USER || process.env.PGUSER,
        password: process.env.DATABASE_PASSWORD || process.env.PGPASSWORD,
        port: databasePort,
        connectionTimeoutMillis,
        ...(resolvedSsl !== undefined ? { ssl: resolvedSsl } : {})
    };
}

function poolConfig(defaultMax = 10) {
    return {
        min: numberFromEnv('DATABASE_POOL_MIN', 0),
        max: numberFromEnv('DATABASE_POOL_MAX', defaultMax),
        idleTimeoutMillis: numberFromEnv('DATABASE_IDLE_TIMEOUT_MS', 30000)
    };
}

function selectedEnvironment() {
    const envArg = process.argv.find((arg) => arg.startsWith('--env='));
    const envIndex = process.argv.indexOf('--env');

    if (envArg) {
        return envArg.split('=')[1];
    }

    if (envIndex !== -1 && process.argv[envIndex + 1]) {
        return process.argv[envIndex + 1];
    }

    return process.env.NODE_ENV || 'development';
}

function summarizeConnection(connection) {
    if (connection.connectionString) {
        const url = parsedUrl(connection.connectionString);

        return {
            source: 'url',
            host: url ? url.hostname : '(unparseable)',
            port: url && url.port ? url.port : '(default)',
            database: url && url.pathname ? url.pathname.replace(/^\//, '') : '(unknown)'
        };
    }

    return {
        source: 'env',
        host: connection.host || '(empty)',
        port: connection.port || '(default)',
        database: connection.database || '(empty)'
    };
}

function logKnexConfig(configs) {
    if (process.env.KNEX_CONFIG_LOG === 'false') {
        return;
    }

    const environment = selectedEnvironment();
    const config = configs[environment];

    if (!config || (environment === 'development' && process.env.KNEX_CONFIG_LOG !== 'true')) {
        return;
    }

    const connection = summarizeConnection(config.connection);
    const ssl = Object.prototype.hasOwnProperty.call(config.connection, 'ssl') && config.connection.ssl ? 'enabled' : 'disabled';
    const pool = config.pool ? `${config.pool.min}-${config.pool.max}` : 'default';

    console.log(`[knex] env=${environment} source=${connection.source} host=${connection.host} port=${connection.port} database=${connection.database} ssl=${ssl} pool=${pool} acquireTimeoutMs=${config.acquireConnectionTimeout || 'default'}`);
}

/**
 * @type { Object.<string, import("knex").Knex.Config> }
 */
const configs = {
    development: {
        client: 'postgresql',
        connection: connectionConfig(),
        migrations: {
            tableName: 'knex_migrations'
        }
    },
    production: {
        client: 'postgresql',
        connection: connectionConfig({ useSsl: true }),
        acquireConnectionTimeout: numberFromEnv('DATABASE_ACQUIRE_TIMEOUT_MS', 30000),
        pool: poolConfig(),
        migrations: {
            tableName: 'knex_migrations'
        }
    }
};

// The message of a failed query would otherwise quote its values, such as addresses and
// password hashes, wherever it is logged.
Object.values(configs).forEach((config) => { config.compileSqlOnError = false; });

logKnexConfig(configs);

module.exports = configs;
