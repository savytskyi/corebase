'use strict';
// Brings the database up to date before the server starts. Like `knex migrate:latest`, which
// prints the rows that a failed migration was working on.
require('dotenv').config();
// Reject invalid application settings before a deployment can change the database.
if (process.argv.includes('--startup')) {
    require('./utils/config_check').assertConfig({warn: false});
}
const {handleFatalErrors, endWith} = require('./utils/fatal');
handleFatalErrors();
const path = require('path');
const knex = require('./models/db');

async function migrate() {
    const [, names] = await knex.migrate.latest({directory: path.join(__dirname, 'migrations')});
    console.log(names.length > 0 ? `${names.length} migrations applied:\n${names.join('\n')}` : 'The database is up to date');
    await knex.destroy();
}

migrate().catch((err) => endWith('Migration failed', err));
