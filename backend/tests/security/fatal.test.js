'use strict';
// What a process leaves behind when it dies. The real entry points run in processes of their own.
const {before, test} = require('node:test');
const assert = require('node:assert');
const {spawnSync} = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const root = path.resolve(__dirname, '../..');
if (process.env.DATABASE_HOST !== '127.0.0.1') throw new Error('Run these tests through tests/security/run.js');

const SECRETS = ['private@synthetic.test', '555-0123', 'hunter2', 'tok-en-of-somebody', 'sk_live_abcdefghijkl', 'Private Name', '$2a$'];
// As the libraries make them: with the query, the row and the request attached.
const ERROR = `Object.assign(new Error('Broken for private@synthetic.test (+1 415-555-0123), Bearer tok-en-of-somebody,\\n    at private@synthetic.test postgres://corebase:hunter2@db:5432/corebase, key sk_live_abcdefghijkl',
    {cause: new Error('password=hunter2 refused')}), {code: 'E_TEST', detail: 'Key (email, full_name)=(private@synthetic.test, Private Name) exists',
    parameters: ['private@synthetic.test', '$2a$10$hash'], config: {headers: {authorization: 'Bearer tok-en-of-somebody'}}})`;

// Runs an entry point with `preload` loaded before it.
function run(file, preload, env = {}, {startup = false} = {}) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cb-fatal-'));
    try {
        const first = path.join(dir, 'preload.js');
        fs.writeFileSync(first, preload);
        const command = startup ? 'sh' : process.execPath;
        const args = startup ? [file] : ['--require', first, file];
        const settings = startup ? {NODE_OPTIONS: '--require=' + first} : {};
        const {status, signal, stdout, stderr} = spawnSync(command, args,
            {cwd: root, encoding: 'utf8', timeout: 30000, env: {...process.env, PORT: '0', ...settings, ...env}});
        return {status, signal, output: stdout + stderr};
    } finally {
        fs.rmSync(dir, {recursive: true, force: true});
    }
}

function assertSafe({status, signal, output}, expected = /Broken for \[email\][\s\S]*E_TEST[\s\S]*\n\s+at /) {
    assert.deepStrictEqual([status, signal], [1, null], output);
    for (const secret of SECRETS) assert.ok(!output.includes(secret), `logged ${secret}:\n${output}`);
    assert.match(output, expected, 'still tells what went wrong, and where');
}

const later = (code) => `setTimeout(() => { ${code} }, 100);`;

// Background jobs start with the API. Without the schema their errors can
// replace the failure captured by the fake reporter when this file runs alone.
before(() => {
    const {status, output} = run('migrate.js', '');
    assert.strictEqual(status, 0, output);
    assert.match(output, /migrations? applied|up to date/i);
});

test('an exception that nobody catches', () => {
    assertSafe(run('app.js', later(`throw ${ERROR};`)));
});

test('a rejection that nobody handles, with an error or with something else', () => {
    assertSafe(run('app.js', later(`Promise.reject(${ERROR});`)));
    assertSafe(run('app.js', later('Promise.reject({email: "private@synthetic.test", password: "hunter2"});')), /rejection/i);
    assertSafe(run('app.js', later('Promise.reject("no mailbox private@synthetic.test");')), /no mailbox \[email\]/);
});

test('an error while the server starts', () => {
    assertSafe(run('app.js', `const Module = require('module');
        const load = Module._load;
        Module._load = function (name) { if (name === 'koa') throw ${ERROR}; return load.apply(this, arguments); };`));
});

test('an error outside of any middleware, such as a response that breaks off', () => {
    const result = run('app.js', later(`const app = require(${JSON.stringify(path.join(root, 'app.js'))});
        app.callback();
        app.emit('error', ${ERROR});
        process.exit(1);`));
    assertSafe(result);
});

test('the error reporting service hears of it before the process ends, without the secrets', () => {
    // Stands in for the library, and prints what it would send.
    const result = run('app.js', `const Module = require('module');
        const load = Module._load;
        class Rollbar {
            constructor(options) { if (options.captureUncaught || options.captureUnhandledRejections) console.log('RAW CAPTURE'); }
            error(...args) { this.sent = args; }
            wait(done) { setTimeout(() => { console.log('SENT', require('util').inspect(this.sent, {depth: 9, showHidden: true})); done(); }, 50); }
        }
        Module._load = function (name) { return name === 'rollbar' ? Rollbar : load.apply(this, arguments); };
        ${later(`throw ${ERROR};`)}`, {ROLLBAR_ACCESS_TOKEN: 'x', NODE_ENV: 'production', PUBLIC_URL: 'http://localhost'});
    assertSafe(result, /SENT[\s\S]*Broken for \[email\]/);
    assert.ok(!result.output.includes('RAW CAPTURE'), 'the library would report the error as it is');
});

test('a migration that fails while the server starts', () => {
    const result = run('start.sh', `const Module = require('module');
        const net = require('net');
        net.Server.prototype.listen = () => { console.error('UNEXPECTED API LISTENER'); };
        const load = Module._load;
        Module._load = function (name) {
            if (name !== 'knex') return load.apply(this, arguments);
            return () => ({migrate: {latest: async () => { throw ${ERROR}; }}, destroy: async () => {}});
        };`, {}, {startup: true});
    assertSafe(result, /Migration failed[\s\S]*Broken for \[email\][\s\S]*E_TEST/);
    assert.doesNotMatch(result.output, /UNEXPECTED API LISTENER/);
});

test('a second migration reports an up-to-date database', () => {
    const {status, output} = run('migrate.js', '');
    assert.strictEqual(status, 0, output);
    assert.match(output, /up to date/i);
});
