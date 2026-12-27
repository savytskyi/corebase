// Read-only operator check. Match the widget resolver's conversion exactly.
require('dotenv').config();
const knex = require('../models/db');
const {toId} = require('../utils/authz');

async function main() {
    try {
        const businesses = await knex('businesses').select('id', 'url_handle').orderBy('id');
        const ids = new Set(businesses.map(({id}) => id));
        for (const {id, url_handle} of businesses) {
            const numericId = toId(url_handle);
            if (numericId === null) continue;
            const resolvesTo = ids.has(numericId) ? numericId : id;
            console.log(JSON.stringify({business_id: id, url_handle, numeric_id: numericId, widget_business_id: resolvesTo}));
        }
    } finally {
        await knex.destroy();
    }
}

main().catch(() => {
    console.error('Could not read business handles. Check the database configuration');
    process.exitCode = 1;
});
