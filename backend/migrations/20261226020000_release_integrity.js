exports.up = async (knex) => {
    await knex.schema.alterTable('businesses', (table) => {
        table.integer('stripe_status_revision').notNullable().defaultTo(0);
    });
    await knex.schema.alterTable('bookings', (table) => {
        table.uuid('cancellation_attempt');
        table.timestamp('cancellation_started_at');
    });
    await knex.schema.alterTable('notification_users', (table) => {
        table.string('delivery_state').notNullable().defaultTo('pending');
    });
    // The old application did not record whether an unfinished delivery reached the provider.
    await knex.raw(`update notification_users set delivery_state = case
        when is_sent then 'accepted' when is_failed then 'failed' else 'uncertain' end`);
    await knex.raw(`create index notification_users_delivery_recovery
        on notification_users (updated_at) where delivery_state in ('pending', 'sending')`);
};

exports.down = async (knex) => {
    await knex.raw('drop index notification_users_delivery_recovery');
    await knex.schema.alterTable('notification_users', (table) => table.dropColumn('delivery_state'));
    await knex.schema.alterTable('bookings', (table) => table.dropColumns('cancellation_attempt', 'cancellation_started_at'));
    await knex.schema.alterTable('businesses', (table) => table.dropColumn('stripe_status_revision'));
};
