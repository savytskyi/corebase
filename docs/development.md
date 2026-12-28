# Local development

Use Node 24 (`.nvmrc`), Yarn Classic (1.x), PostgreSQL 18, and Redis. Start PostgreSQL and Redis before running these commands. Install Chrome for web tests.

Make sure the PostgreSQL commands are on your `PATH`. For Homebrew's versioned formula, run
`export PATH="$(brew --prefix postgresql@18)/bin:$PATH"`. Run `make check` before creating the database.

Copy the example environment, then enable the local development settings. Replace the Compose
`PUBLIC_URL` with `http://localhost:4200` so emailed links point to Ember's development server.
The API prefix can be written as `/api/v1` or `api/v1`.

    make check
    cp -n .env.example .env   # enable the local block and set DATABASE_PASSWORD
    createuser --pwprompt corebase && createdb --owner=corebase corebase
    make setup
    make migrate
    make backend              # terminal 1, http://localhost:3000
    make frontend             # terminal 2, http://localhost:4200

In development the SMS code `111111` is accepted and no SMS is sent. Never expose
a development instance.

## Tests

    make lint test                          # backend and web lint plus tests

    (cd backend && yarn lint)                 # `yarn lint:fix` corrects what it can
    (cd backend && yarn test)                 # architecture, configuration, emails, providers, rate limiter
    (cd backend && yarn test:security)        # security, booking and API contract tests on a throwaway PostgreSQL and Redis
    (cd frontend && yarn lint && yarn test:ember)
    make setup-mobile check-mobile          # Flutter 3.50.1 on the PATH

Database-backed suites and real-API integration tests start the API with production settings by default.
`tests/security/development.test.js` covers those exceptions, in both modes.

`test:security` blocks non-local network access. The suites look for `initdb` and `pg_ctl` using
`pg_config --bindir`, Homebrew PostgreSQL 18, then `PATH`. Set `PG_BIN` to override discovery,
for example `PG_BIN=/usr/lib/postgresql/18/bin make test`. Use `REDIS_SERVER_BIN` to override
`redis-server`. The tests start their own services on loopback.

### Clients against the real API

    (cd backend && yarn test:integration web)       # Ember pages in Chrome
    (cd backend && yarn test:integration mobile)    # Flutter requests and models; Flutter 3.50.1 on the PATH

The other client tests answer themselves, so they can not notice that the API expects
something else. These start the real API on a throwaway PostgreSQL and Redis, with only
the providers behind it (Stripe, Mailgun, Firebase and so on) replaced, and run
`frontend/tests/acceptance/integration-api-test.js` or `mobile/api_test/` against it.
Requests come from the apps' own pages, stores and models.
`backend/tests/integration/server.js` also answers the few things a test needs from
outside the app: fresh data, the emails that were sent, a declined card, a bank that asks
for approval, bookings whose time to pay is over, a passed security check, a server without optional services.

## Dependencies

`resolutions` in `frontend/package.json` lift vulnerable packages that only build tools
ask for. Drop one when the tool that needs it moves on. `array-unique` is there for
`@fortawesome/ember-fontawesome`, which uses it without declaring it.

The web app uses native Fetch in its supported browsers. Ember Simple Auth
still declares the older polyfill as a peer. The build supplies the import
used by its authenticators through `vendor/native-fetch.js`.
