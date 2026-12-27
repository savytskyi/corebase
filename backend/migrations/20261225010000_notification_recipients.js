// The ids of all recipients did not fit in 255 characters once there were about fifty.
exports.up = (knex) => knex.schema.alterTable('notifications', (table) => {
    table.text('user_ids').notNullable().alter();
});

exports.down = (knex) => knex.schema.alterTable('notifications', (table) => {
    table.string('user_ids').notNullable().alter();
});
