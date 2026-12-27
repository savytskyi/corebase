// Adds only: nothing existing is changed, so historical duplicate rows can not make it fail.
exports.up = async function (knex) {
    await knex.schema.alterTable('transactions', (t) => {
        // Set while a card payment holds a booking, so a booking can not be charged twice.
        t.integer('active_booking_id').unique();
        t.string('currency');
    });
    await knex.schema.createTable('stripe_events', (t) => {
        t.string('id').primary();
        t.string('type').notNullable();
        t.datetime('created_at').notNullable();
    });
};

exports.down = async function (knex) {
    await knex.schema.dropTable('stripe_events');
    await knex.schema.alterTable('transactions', (t) => t.dropColumns('active_booking_id', 'currency'));
};
