// A device belongs to one person, and every business has a URL handle. See docs/database.md#migrations.
const {randomInt} = require('crypto');

exports.up = async function (knex) {
    // Nothing may be added between the clean-up and the constraint.
    await knex.raw('lock table device_tokens in share row exclusive mode');
    // Several registrations of one device: the last one is of whoever used it last. The app
    // registers again whenever it starts, so nobody loses their messages for long.
    await knex.raw(`delete from device_tokens older using device_tokens newer
        where newer.token = older.token and newer.id > older.id`);
    await knex.schema.alterTable('device_tokens', (table) => table.unique('token'));

    // A name without Latin letters gave the first business an empty handle, which no address can
    // have. Later ones got "-1234": those work, and may have been shared, so they stay.
    const nameless = await knex('businesses').whereNull('url_handle').orWhere({url_handle: ''}).pluck('id');
    for (const id of nameless) {
        let handle;
        do handle = `business-${randomInt(100, 1000000)}`;
        while (await knex('businesses').where({url_handle: handle}).first('id'));
        await knex('businesses').where({id}).update({url_handle: handle});
    }
};

// The new handles stay: they may be in use.
exports.down = (knex) => knex.schema.alterTable('device_tokens', (table) => table.dropUnique('token'));
