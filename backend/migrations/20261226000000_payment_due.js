// Until when a booking waits to be paid online. Bookings from before have no such time and are
// never cancelled for it: their customers were not told of one. See docs/database.md#migrations.
exports.up = async function (knex) {
    await knex.schema.alterTable('bookings', (t) => t.datetime('payment_due_at'));
    // For the search in models/bookings/expiry.js, which only looks at what is still to come.
    await knex.raw(`create index bookings_payment_due_index on bookings (start_at)
        where payment_due_at is not null and cancelled_at is null`);
};

exports.down = (knex) => knex.schema.alterTable('bookings', (t) => t.dropColumn('payment_due_at'));
