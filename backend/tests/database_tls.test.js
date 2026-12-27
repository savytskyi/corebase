'use strict';
// Database connections check the server's certificate. Talks to a local stand-in for
// PostgreSQL that offers TLS with a certificate made for this run.
const assert = require('assert');
const {execFileSync, spawnSync} = require('child_process');
const fs = require('fs');
const net = require('net');
const os = require('os');
const path = require('path');
const tls = require('tls');

const root = path.resolve(__dirname, '..');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cb-tls-'));
const file = (name) => path.join(dir, name);

function certificate(name, host) {
    execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2', '-subj', `/CN=${host}`,
        '-addext', `subjectAltName=DNS:${host}`, '-keyout', file(`${name}.key`), '-out', file(`${name}.crt`)], {stdio: 'ignore'});
}

// The ssl option of the production settings under an environment.
function settings(env) {
    const script = "const c=require('./knexfile').production.connection;process.stdout.write(JSON.stringify({ssl:c.ssl,url:c.connectionString,hostname:typeof c.ssl?.checkServerIdentity}))";
    const {stdout, stderr} = spawnSync(process.execPath, ['-e', script], {cwd: root, encoding: 'utf8',
        env: {PATH: process.env.PATH, KNEX_CONFIG_LOG: 'false', DATABASE_NAME: 'x', ...env}});
    return stdout ? JSON.parse(stdout) : {error: stderr};
}

// Connects like the application does; resolves with what went wrong, or 'secure'.
function connect(port, env) {
    const script = `const {Client}=require('pg');const c=new Client(require('./knexfile').production.connection);
        c.on('error',()=>{});c.connect().then(()=>console.log('connected'),(e)=>console.log(e.code||e.message));`;
    return new Promise((resolve) => {
        const child = require('child_process').spawn(process.execPath, ['-e', script], {cwd: root,
            env: {PATH: process.env.PATH, KNEX_CONFIG_LOG: 'false', DATABASE_CONNECTION_TIMEOUT_MS: '5000',
                DATABASE_HOST: 'localhost', DATABASE_PORT: String(port), DATABASE_NAME: 'x', DATABASE_USER: 'x', ...env}});
        let out = '';
        child.stdout.on('data', (chunk) => { out += chunk; });
        child.on('close', () => resolve(out.trim()));
    });
}

(async () => {
    certificate('good', 'localhost');
    certificate('othername', 'db.example.com');
    let current = 'good';
    let handshakes = 0;
    const server = net.createServer((socket) => {
        socket.on('error', () => {});
        socket.once('data', () => {
            socket.write('S');
            const secure = new tls.TLSSocket(socket, {isServer: true, key: fs.readFileSync(file(`${current}.key`)), cert: fs.readFileSync(file(`${current}.crt`))});
            secure.on('error', () => {});
            // The client only sends its startup message (user name) after accepting the certificate.
            secure.once('data', () => { handshakes++; secure.end(); });
        });
    });
    await new Promise((resolve) => server.listen(0, 'localhost', resolve));
    const {port} = server.address();
    const accepted = async (env) => { const before = handshakes; await connect(port, env); return handshakes > before; };
    const url = (query) => ({DATABASE_URL: `postgres://x@localhost:${port}/x${query}`});
    const ca = {DATABASE_SSL_CA: file('good.crt')};
    try {
        const cases = [
            ['an unknown certificate', {DATABASE_SSL: 'true'}, false],
            ['sslmode=require', url('?sslmode=require'), false],
            ['PGSSLMODE=require', {PGSSLMODE: 'require'}, false],
            ['a certificate of the configured authority', {DATABASE_SSL: 'true', ...ca}, true],
            ['a connection string and the configured authority', {...url('?sslmode=verify-full'), ...ca}, true],
            ['a connection string with sslrootcert', url(`?sslmode=verify-full&sslrootcert=${file('good.crt')}`), true],
            ['an explicit opt-out', {PGSSLMODE: 'no-verify'}, true],
            ['an explicit opt-out in the connection string', url('?sslmode=no-verify'), true],
        ];
        for (const [name, env, expected] of cases) assert.strictEqual(await accepted(env), expected, name);

        current = 'othername';
        const other = {DATABASE_SSL_CA: file('othername.crt')};
        assert.strictEqual(await accepted({DATABASE_SSL: 'true', ...other}), false, 'a certificate for another host');
        assert.strictEqual(await accepted({PGSSLMODE: 'verify-ca', ...other}), true, 'verify-ca does not check the host name');
    } finally {
        server.close();
        fs.rmSync(dir, {recursive: true, force: true});
    }

    // Remote databases use TLS unless it is switched off; local ones do not need it.
    assert.strictEqual(settings({DATABASE_HOST: 'db.example.com'}).ssl.rejectUnauthorized, true);
    assert.strictEqual(settings({DATABASE_URL: 'postgres://x@db.example.com/x'}).ssl.rejectUnauthorized, true);
    assert.strictEqual(settings({DATABASE_HOST: 'db'}).ssl, false);
    assert.strictEqual(settings({DATABASE_HOST: 'db.example.com', DATABASE_SSL: 'false'}).ssl, false);
    assert.strictEqual(settings({DATABASE_URL: 'postgres://x@db.example.com/x?sslmode=require', DATABASE_SSL: 'false'}).url, 'postgres://x@db.example.com/x');
    assert.match(settings({DATABASE_HOST: 'db.example.com', DATABASE_SSL_CA: '/nope.crt'}).error, /DATABASE_SSL_CA/);
    console.log('database tls: ok');
})().catch((err) => { console.error(err); process.exit(1); });
