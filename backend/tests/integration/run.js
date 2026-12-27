'use strict';
// Runs the integration tests of a client against the real API:
//   node tests/integration/run.js web|mobile [arguments for the test command]
const {fork, spawn} = require('child_process');
const {once} = require('events');
const path = require('path');
const {withServices, freePort} = require('../services');
const {ENVIRONMENT} = require('../fake_phone');

const root = path.resolve(__dirname, '../../..');

// How each client is tested, given the address of the API and of the control server.
const CLIENTS = {
    web: ({api, control, port}) => ({
        cwd: path.join(root, 'frontend'),
        command: ['yarn', 'test:ember', '--test-port', String(port), '--filter', 'Integration API'],
        env: {INTEGRATION_API: api, INTEGRATION_CONTROL: control},
    }),
    mobile: ({api, control}) => ({
        cwd: path.join(root, 'mobile'),
        command: ['flutter', 'test', 'api_test', `--dart-define=API_BASE_URL=${api}/api/v1/`,
            '--dart-define=STRIPE_PUBLISHABLE_KEY=pk_test_mock', `--dart-define=INTEGRATION_CONTROL=${control}`],
    }),
};

const [name, ...extra] = process.argv.slice(2);
if (!CLIENTS[name]) {
    console.error(`Usage: run.js ${Object.keys(CLIENTS).join('|')}`);
    process.exit(2);
}

const settings = (port) => ({
    PUBLIC_URL: `http://localhost:${port}`,
    CORS_ORIGINS: `http://localhost:${port}`,
    ...ENVIRONMENT,
});

withServices(async (env) => {
    // A free port of its own, so that the web tests can run next to the others.
    const port = await freePort();
    const server = fork(path.join(__dirname, 'server.js'), {env: {...env, ...settings(port)}});
    const failed = once(server, 'exit').then(() => { throw new Error('The API did not start'); });
    failed.catch(() => {}); // it also exits at the end
    const [addresses] = await Promise.race([once(server, 'message'), failed]);
    try {
        const {cwd, command: [program, ...args], env: extraEnv} = CLIENTS[name]({...addresses, port});
        const tests = spawn(program, [...args, ...extra], {cwd, stdio: 'inherit', env: {...process.env, ...extraEnv}});
        const [status] = await once(tests, 'exit');
        return status;
    } finally {
        server.kill();
    }
}).then((status) => process.exit(status ?? 1), (err) => {
    console.error(err);
    process.exit(1);
});
