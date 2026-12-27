exports.up = (knex) => knex.schema.alterTable('messages', (table) => {
    table.index(['business_id', 'room_id', 'id']);
});

exports.down = (knex) => knex.schema.alterTable('messages', (table) => {
    table.dropIndex(['business_id', 'room_id', 'id']);
});
