// Email addresses and phone numbers identify an account once they have been proven.
// Before, any account could occupy an address it had only typed, and "A@x" and "a@x"
// were two people. See docs/database.md#migrations. No account is merged, removed or signed out.

exports.up = async function (knex) {
    await knex.schema.alterTable('users', (table) => {
        table.string('pending_password'); // takes effect when the code sent with it is used
        table.string('pending_email'); // the address a signed-in person is confirming
        table.boolean('email_conflict').notNullable().defaultTo(false);
    });

    // One spelling per address, except where accounts that differ only by case exist: those
    // keep theirs, so that each of their owners still reaches the right one.
    await knex.raw(`
        UPDATE users SET email = lower(email)
        WHERE deleted_at IS NULL AND email <> lower(email) AND NOT EXISTS (
            SELECT 1 FROM users other WHERE other.id <> users.id AND lower(other.email) = lower(users.email))`);
    // Of several proven accounts with one address, all but the oldest are exempt from the index below.
    await knex.raw(`
        UPDATE users SET email_conflict = true
        WHERE deleted_at IS NULL AND is_email_verified AND EXISTS (
            SELECT 1 FROM users older WHERE older.id < users.id AND older.deleted_at IS NULL
                AND older.is_email_verified AND lower(older.email) = lower(users.email))`);

    await knex.schema.alterTable('users', (table) => {
        table.dropUnique('email');
        table.dropUnique('phone_number');
    });
    await knex.raw(`CREATE UNIQUE INDEX users_proven_email_unique ON users (lower(email))
        WHERE is_email_verified AND deleted_at IS NULL AND NOT email_conflict`);
    await knex.raw(`CREATE UNIQUE INDEX users_proven_phone_unique ON users (phone_number)
        WHERE is_phone_verified AND deleted_at IS NULL`);
    await knex.raw('CREATE INDEX users_email_lookup ON users (lower(email))');
    await knex.raw('CREATE INDEX users_phone_lookup ON users (phone_number)');
};

// Fails, changing nothing, once two accounts share an unproven address or number. The
// original letter case of addresses is not restored.
exports.down = async function (knex) {
    for (const name of ['users_proven_email_unique', 'users_proven_phone_unique', 'users_email_lookup', 'users_phone_lookup']) {
        await knex.raw('DROP INDEX ??', [name]);
    }
    await knex.schema.alterTable('users', (table) => {
        table.unique('email');
        table.unique('phone_number');
        table.dropColumns('pending_password', 'pending_email', 'email_conflict');
    });
};
