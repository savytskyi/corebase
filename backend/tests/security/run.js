'use strict';
// Runs the security regression tests against a throwaway PostgreSQL and Redis
// (see ../services.js). No external service is contacted (see harness.js).
const {spawnSync} = require('child_process');
const fs = require('fs');
const path = require('path');
const {withServices} = require('../services');

// Arguments name test files or directories; by default every backend suite runs.
const targets = process.argv.length > 2 ? process.argv.slice(2) : [__dirname, path.join(__dirname, '../booking'), path.join(__dirname, '../contract')];
const files = targets.flatMap((target) => fs.statSync(target).isDirectory()
    ? fs.readdirSync(target).filter((f) => f.endsWith('.test.js')).map((f) => path.join(target, f))
    : [target]);

withServices((env) => {
    for (const name of ['UPDATE_SNAPSHOT', 'VERBOSE_TESTS']) {
        if (process.env[name]) env[name] = process.env[name];
    }
    return spawnSync(process.execPath, ['--test', '--test-concurrency=1', ...files], {stdio: 'inherit', env}).status;
}).then((status) => process.exit(status ?? 1));
