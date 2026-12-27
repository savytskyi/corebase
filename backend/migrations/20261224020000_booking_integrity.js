// Database guards for bookings, and the indexes their queries use.
//
// Existing data can not make this fail: foreign keys and checks apply to new and changed
// rows only, and items that already overlap are flagged instead of rejected.
// See docs/database.md for upgrade limitations.

// [table, column, referenced table]
const FOREIGN_KEYS = [
    ['venues', 'business_id', 'businesses'],
    ['services', 'business_id', 'businesses'],
    ['bookings', 'business_id', 'businesses'],
    ['bookings', 'venue_id', 'venues'],
    ['bookings', 'customer_id', 'users'],
    ['booking_items', 'business_id', 'businesses'],
    ['booking_items', 'booking_id', 'bookings'],
    ['booking_items', 'venue_id', 'venues'],
    ['booking_items', 'service_id', 'services'],
    ['booking_items', 'employee_id', 'users'],
    ['employee_schedules', 'business_id', 'businesses'],
    ['employee_schedules', 'venue_id', 'venues'],
    ['employee_schedules', 'employee_id', 'users'],
    ['transactions', 'booking_id', 'bookings'],
    ['reviews', 'booking_id', 'bookings'],
    ['user_businesses', 'business_id', 'businesses'],
    ['user_businesses', 'user_id', 'users'],
    ['user_services', 'service_id', 'services'],
    ['user_services', 'employee_id', 'users'],
    ['user_venues', 'venue_id', 'venues'],
    ['user_venues', 'user_id', 'users'],
    ['service_venues', 'service_id', 'services'],
    ['service_venues', 'venue_id', 'venues'],
];

const INDEXES = [
    ['bookings', ['business_id', 'start_at']],
    ['bookings', ['customer_id']],
    ['booking_items', ['booking_id']],
    ['booking_items', ['employee_id', 'start_at']],
    ['employee_schedules', ['business_id', 'venue_id']],
    ['user_businesses', ['user_id', 'business_id']],
    ['user_businesses', ['business_id']],
    ['user_services', ['business_id', 'employee_id']],
    ['service_venues', ['venue_id']],
    ['transactions', ['booking_id']],
    ['reviews', ['booking_id']],
    ['venues', ['business_id']],
    ['services', ['business_id']],
];

const keyName = (table, column) => `${table}_${column}_foreign`;

exports.up = async function (knex) {
    // Trusted since PostgreSQL 13: the database owner may create it.
    await knex.raw('create extension if not exists btree_gist');

    // Cancellation used to write the booking and its items separately.
    await knex.raw(`update booking_items i set cancelled_at = b.cancelled_at, cancelled_by_user_id = b.cancelled_by_user_id
        from bookings b where b.id = i.booking_id and b.cancelled_at is not null and i.cancelled_at is null`);

    await knex.schema.alterTable('booking_items', (t) => t.boolean('overlap_exempt').notNullable().defaultTo(false));
    // Of each set of conflicting items, all but the oldest are exempt from the constraint.
    await knex.raw(`update booking_items later set overlap_exempt = true
        where later.cancelled_at is null and later.start_at < later.end_at and exists (
            select 1 from booking_items earlier
            where earlier.employee_id = later.employee_id and earlier.id < later.id and earlier.cancelled_at is null
            and earlier.start_at < earlier.end_at
            and earlier.start_at < later.end_at and earlier.end_at > later.start_at)`);
    await knex.raw(`alter table booking_items add constraint booking_items_no_overlap
        exclude using gist (employee_id with =, tstzrange(start_at, end_at) with &&)
        where (cancelled_at is null and not overlap_exempt and start_at < end_at)
        deferrable initially immediate`);

    for (const table of ['bookings', 'booking_items']) {
        await knex.raw(`alter table ${table} add constraint ${table}_time_order
            check (cancelled_at is not null or end_at > start_at) not valid`);
    }
    for (const [table, column, target] of FOREIGN_KEYS) {
        await knex.raw('alter table ?? add constraint ?? foreign key (??) references ?? (id) not valid',
            [table, keyName(table, column), column, target]);
    }
    for (const [table, columns] of INDEXES) {
        await knex.schema.alterTable(table, (t) => t.index(columns));
    }
};

// Removes the guards. The item cancellations repaired by up() are kept.
exports.down = async function (knex) {
    for (const [table, columns] of INDEXES) {
        await knex.schema.alterTable(table, (t) => t.dropIndex(columns));
    }
    for (const [table, column] of FOREIGN_KEYS) {
        await knex.raw('alter table ?? drop constraint ??', [table, keyName(table, column)]);
    }
    for (const table of ['bookings', 'booking_items']) {
        await knex.raw(`alter table ${table} drop constraint ${table}_time_order`);
    }
    await knex.raw('alter table booking_items drop constraint booking_items_no_overlap');
    await knex.schema.alterTable('booking_items', (t) => t.dropColumn('overlap_exempt'));
};
