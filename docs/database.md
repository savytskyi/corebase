# Database

PostgreSQL 18 (tested). Redis 7 (tested) holds rate limits only.

## Initialization

Compose creates an empty database and user from `.env` on the first start. The
backend then applies the migrations. The database starts without sample data or
accounts. Follow [first-account setup](self-hosting.md#first-account) to create
an owner and a test business. Integration tests create synthetic fixtures in
their own disposable database.

Without Docker:

Follow the [local development setup](development.md) to create a role and database, configure `.env`, and run `make migrate`.

## Migrations

Files are in `backend/migrations/`. Status and manual run:

    docker compose exec backend node_modules/.bin/knex migrate:status --env=production
    docker compose exec backend node_modules/.bin/knex migrate:latest --env=production

- Never edit or rename an applied migration; add a new one.
- Some migrations change or consolidate existing records. Back up before applying them.
  This release supports fresh installations on an empty database. The self-hosting
  migration drops commercial tables and columns. Its rollback requires restoring
  a pre-migration backup.
- Commercial database upgrades are unsupported. Existing overlaps can remain exempt,
  and some booking constraints apply to new writes without validating historical rows.
  A legacy upgrade would require a tested restore and rehearsal with representative data.
- The booking integrity migration uses the PostgreSQL `btree_gist` extension.
- The identity and uniqueness migrations normalize account lookups and report duplicate
  memberships, links and Stripe customers in `migration_conflicts`.
- The payment due and release integrity migrations add state used by payment expiry,
  cancellation and notification recovery.
- Run one backend instance: each one migrates on start.

## Backup and restore

    docker compose exec -T db sh -c 'pg_dump -U "$POSTGRES_USER" -Fc "$POSTGRES_DB"' > corebase.dump
    docker compose stop backend
    docker compose exec -T db sh -c 'pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --clean --if-exists --exit-on-error --single-transaction' < corebase.dump
    docker compose start backend

Schedule the dump and test a restore. `docker compose down -v` deletes the data.
