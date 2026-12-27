// One membership per person and business, one link per person or service and venue, one Stripe
// customer per person and business, and one review per booking.
//
// Existing data can not make this fail, and nothing is lost: every row that is merged, replaced
// or found to break a new rule is reported in `migration_conflicts`, with its original content.
// See docs/database.md#migrations.

const REPORT = 'migration_conflicts';

// [table, the columns that identify a link, the table that says which business it belongs to]
const LINKS = [
    ['user_venues', ['user_id', 'venue_id'], 'venues', 'venue_id'],
    ['user_services', ['employee_id', 'service_id'], 'services', 'service_id'],
    ['service_venues', ['service_id', 'venue_id'], 'venues', 'venue_id'],
];
const ROLES = ['is_owner', 'is_admin', 'is_manager', 'is_employee', 'is_customer'];
const MONEY = `(payment_method_type = 'cash' or stripe_payment_intent_id is not null)
    and stripe_status is distinct from 'refunded'`;

// Reports rows. `select` yields: row_id, kept_id, row_data.
const report = (knex, table, action, reason, select) => knex.raw(
    `insert into ${REPORT} (table_name, action, reason, row_id, kept_id, row_data)
     select ?, ?, ?, found.row_id, found.kept_id, found.row_data from (${select}) found`, [table, action, reason]);

const removeReported = (knex, table) => knex.raw(
    `delete from ${table} where id in (select row_id from ${REPORT} where table_name = ? and action = 'removed')`, [table]);

async function uniqueLinks(knex, [table, columns, parent, parentColumn]) {
    const key = columns.map((column) => `l.${column}`).join(', ');
    // The link that works is kept: of the right business, then enabled, then the oldest.
    await report(knex, table, 'removed', 'duplicate link', `
        select id as row_id, kept_id, row_data from (
            select l.id, to_jsonb(l) as row_data, first_value(l.id) over best as kept_id
            from ${table} l left join ${parent} p on p.id = l.${parentColumn}
            window best as (partition by ${key}
                order by (l.business_id is not distinct from p.business_id) desc, l.enabled desc, l.id)
        ) ranked where id <> kept_id`);
    await removeReported(knex, table);
    await knex.schema.alterTable(table, (t) => t.unique(columns));
}

async function uniqueMemberships(knex) {
    // Only enabled rows ever gave access, so only their roles are added up.
    const ranked = `select m.id, m.user_id, m.business_id, to_jsonb(m) as row_data,
            first_value(m.id) over (partition by m.user_id, m.business_id order by m.enabled desc, m.id) as kept_id,
            count(*) over (partition by m.user_id, m.business_id) as copies
        from user_businesses m`;
    for (const [action, condition] of [['removed', 'id <> kept_id'], ['merged', 'id = kept_id']]) {
        await report(knex, 'user_businesses', action, 'several memberships of one person in one business',
            `select id as row_id, kept_id, row_data from (${ranked}) r where copies > 1 and ${condition}`);
    }
    await knex.raw(`update user_businesses kept set ${ROLES.map((role) => `${role} = total.${role}`).join(', ')}
        from (select user_id, business_id, enabled, ${ROLES.map((role) => `bool_or(${role}) as ${role}`).join(', ')}
            from user_businesses group by user_id, business_id, enabled) total
        where total.user_id = kept.user_id and total.business_id = kept.business_id and total.enabled = kept.enabled
        and kept.id in (select row_id from ${REPORT} where table_name = 'user_businesses' and action = 'merged')`);
    await removeReported(knex, 'user_businesses');
    await knex.schema.alterTable('user_businesses', (t) => t.unique(['user_id', 'business_id']));
}

async function uniqueStripeCustomers(knex) {
    // Kept: the customer on the account in use, then the one that holds the saved cards.
    await report(knex, 'stripe_customers', 'removed', 'several Stripe customers of one person in one business', `
        select id as row_id, kept_id, row_data from (
            select c.id, to_jsonb(c) as row_data, first_value(c.id) over (partition by c.user_id, c.business_id
                order by (c.stripe_account_id is not distinct from b.stripe_account_id) desc,
                    (select count(*) from payment_methods p where p.user_id = c.user_id
                        and p.business_id = c.business_id and p.stripe_customer_id = c.stripe_customer_id) desc, c.id) as kept_id
            from stripe_customers c left join businesses b on b.id = c.business_id
        ) ranked where id <> kept_id`);
    await removeReported(knex, 'stripe_customers');
    await knex.schema.alterTable('stripe_customers', (t) => t.unique(['user_id', 'business_id']));
}

async function reviewRules(knex) {
    await knex.schema.alterTable('reviews', (t) => t.boolean('duplicate_exempt').notNullable().defaultTo(false));
    // Somebody wrote these, so they all stay; the later ones are exempt from the index.
    await report(knex, 'reviews', 'kept', 'several reviews of one booking', `
        select id as row_id, kept_id, row_data from (
            select r.id, to_jsonb(r) as row_data, min(r.id) over (partition by r.booking_id) as kept_id
            from reviews r where r.deleted_at is null
        ) ranked where id <> kept_id`);
    await knex.raw(`update reviews set duplicate_exempt = true where id in
        (select row_id from ${REPORT} where table_name = 'reviews')`);
    await knex.raw(`create unique index reviews_booking_unique on reviews (booking_id)
        where deleted_at is null and not duplicate_exempt`);
    await report(knex, 'reviews', 'kept', 'rating is not 1 to 5', `
        select id as row_id, null::integer as kept_id, to_jsonb(r) as row_data from reviews r
        where deleted_at is null and coalesce(rating not between 1 and 5, true)`);
    // Checks new and changed rows only. A bad one can still be deleted.
    await knex.raw(`alter table reviews add constraint reviews_rating_range
        check (deleted_at is not null or coalesce(rating between 1 and 5, false)) not valid`);
}

exports.up = async function (knex) {
    await knex.schema.createTable(REPORT, (t) => {
        t.increments('id').primary();
        t.datetime('created_at').notNullable().defaultTo(knex.fn.now());
        t.string('table_name').notNullable();
        t.string('action').notNullable(); // removed, merged or kept
        t.string('reason').notNullable();
        t.integer('row_id').notNullable();
        t.integer('kept_id');
        t.jsonb('row_data').notNullable(); // as it was
    });
    // Nothing may be added between the clean-up and the constraint.
    await knex.raw(`lock table user_venues, user_services, service_venues, user_businesses, stripe_customers, reviews
        in share row exclusive mode`);

    for (const link of LINKS) await uniqueLinks(knex, link);
    await uniqueMemberships(knex);
    await uniqueStripeCustomers(knex);
    await reviewRules(knex);
    // New payments claim their booking (transactions.active_booking_id). Old ones are reported only.
    await report(knex, 'transactions', 'kept', 'several payments for one booking', `
        select id as row_id, kept_id, row_data from (
            select t.id, to_jsonb(t) as row_data, min(t.id) over (partition by t.booking_id) as kept_id
            from transactions t where ${MONEY}
        ) ranked where id <> kept_id`);

    // What the service cost when it was booked, so that removing it takes off the same amount.
    // Unknown for existing items.
    await knex.schema.alterTable('booking_items', (t) => t.integer('price_in_cents'));
    await knex.schema.alterTable('transactions', (t) => t.index(['business_id', 'created_at']));

    const summary = await knex(REPORT).select('table_name', 'action', 'reason').count('* as rows')
        .groupBy('table_name', 'action', 'reason').orderBy(['table_name', 'action', 'reason']);
    for (const {table_name, action, reason, rows} of summary) {
        console.log(`Migration: ${rows} rows of ${table_name} ${action} (${reason}). See ${REPORT}.`);
    }
};

// Also brings back the rows that up() removed or merged.
exports.down = async function (knex) {
    await knex.schema.alterTable('transactions', (t) => t.dropIndex(['business_id', 'created_at']));
    await knex.schema.alterTable('booking_items', (t) => t.dropColumn('price_in_cents'));
    await knex.raw('alter table reviews drop constraint reviews_rating_range');
    await knex.raw('drop index reviews_booking_unique');
    await knex.schema.alterTable('reviews', (t) => t.dropColumn('duplicate_exempt'));
    await knex.schema.alterTable('stripe_customers', (t) => t.dropUnique(['user_id', 'business_id']));
    await knex.schema.alterTable('user_businesses', (t) => t.dropUnique(['user_id', 'business_id']));
    for (const [table, columns] of LINKS) {
        await knex.schema.alterTable(table, (t) => t.dropUnique(columns));
    }
    for (const table of ['stripe_customers', 'user_businesses', ...LINKS.map(([name]) => name)]) {
        // Somebody whose membership or link has been removed since does not get it back.
        const rows = `from ${REPORT} r where r.table_name = '${table}' and r.action in ('removed', 'merged')
            and exists (select 1 from ${table} kept where kept.id = r.kept_id)`;
        await knex.raw(`create temporary table restored on commit drop as select r.row_id, r.row_data ${rows}`);
        await knex.raw(`delete from ${table} where id in (select row_id from restored)`);
        await knex.raw(`insert into ${table} select (jsonb_populate_record(null::${table}, row_data)).* from restored`);
        await knex.raw('drop table restored');
    }
    await knex.schema.dropTable(REPORT);
};
