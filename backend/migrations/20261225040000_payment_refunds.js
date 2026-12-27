// Refunds are stored one by one, and the cash setting of a business takes effect.
// See docs/database.md#migrations.
exports.up = async function (knex) {
    await knex.schema.createTable('payment_refunds', (t) => {
        // Of Stripe. A request that Stripe refused is noted, too: the next one needs another idempotency key.
        t.string('id').primary();
        t.integer('transaction_id').notNullable().references('transactions.id').onDelete('CASCADE').index();
        t.integer('amount_in_cents').notNullable();
        t.string('status').notNullable();
        t.datetime('created_at').notNullable();
        t.datetime('updated_at').notNullable();
    });

    // Payments that were cancelled before any money moved were stored as refunded, too.
    await knex.raw(`update transactions t set stripe_status = 'canceled' from bookings b
        where b.id = t.booking_id and t.stripe_status = 'refunded' and t.stripe_payment_intent_id is not null
        and t.stripe_cleared is not true and t.cleared_at is null and b.stripe_refund_id is null`);

    // Nothing read this setting, no page showed it, and it was false unless somebody used the API:
    // cash was always accepted. That stays so until a business decides otherwise.
    await knex('businesses').update({is_cash_payments_available: true});
    await knex.raw(`alter table businesses alter column is_cash_payments_available set default true,
        alter column is_cash_payments_available set not null`);
};

exports.down = async function (knex) {
    await knex.raw(`alter table businesses alter column is_cash_payments_available drop not null,
        alter column is_cash_payments_available set default false`);
    // What the earlier version knows.
    await knex('transactions').where({stripe_status: 'canceled'}).update({stripe_status: 'refunded'});
    await knex('transactions').where({stripe_status: 'refund_pending'}).update({stripe_status: 'refunded', active_booking_id: null});
    await knex.schema.dropTable('payment_refunds');
};
