# Configuration

Compose and the root Makefile load `.env` from the repository root. Start with [`.env.example`](../.env.example) and keep `.env` local. A standalone web build can also read `frontend/.env`. The [mobile build](mobile.md) uses its own Dart defines.

## Validation

The backend checks its settings on start (`backend/utils/config_check.js`):

- **Stops** on a missing production `PUBLIC_URL` (unless `FULL_DOMAIN_FRONTEND` is set), a malformed `PUBLIC_URL`, a missing database name or URL, a non-numeric port, an invalid
  `TRUST_PROXY`, `CORS_ORIGINS` or `PAYMENT_HOLD_MINUTES`, or a missing `DATABASE_SSL_CA` file.
- **Warns** (`[config] warning:`) about incomplete optional integrations. Check [the self-hosting guide](self-hosting.md#what-works-with-which-services) for provider requirements.

The web build fails on a URL without a scheme, a secret Stripe key in
`STRIPE_PUBLISHABLE_KEY`, or invalid JSON in `FIREBASE_CONFIG`.

## Web app values are compiled in

Branding, the Stripe publishable key and other browser settings are built into
the JavaScript. Rebuild after changing them. Use only public client values, including a browser-safe token if you enable Rollbar through Compose.

## Variables not in the example

For installations outside Compose, the backend also accepts the settings below. Compose sets its own database and Redis hosts, disables database TLS for its internal PostgreSQL connection, and trusts its nginx instance as one hop.

| Setting | For |
|---|---|
| `DATABASE_URL`, `PGHOST`, `PGPORT`, `PGUSER`, `PGPASSWORD`, `PGDATABASE` | The database, instead of `DATABASE_*` |
| `DATABASE_SSL`, `PGSSLMODE` | [Database TLS](#database-tls) |
| `DATABASE_POOL_MIN`, `DATABASE_POOL_MAX`, `DATABASE_IDLE_TIMEOUT_MS`, `DATABASE_CONNECTION_TIMEOUT_MS`, `DATABASE_ACQUIRE_TIMEOUT_MS` | Database connections |
| `KNEX_CONFIG_LOG` | `true` or `false`: whether the database settings, without the password, are printed on start |
| `REDIS_URL`, `REDIS_PASSWORD` | Redis |
| `AWS_REGION` | The region of the bucket, if `S3_REGION` is not set |
| `TURNSTILE_TIMEOUT_MS` | How long to wait for Turnstile (5000) |
| `APP_REVISION` | What the version endpoint answers, instead of the version in `package.json` |
| `TOKEN_TTL_SECONDS` | How long a sign-in lasts |
| `AUTH_ATTEMPT_*`, `PHONE_SMS_*`, `STAFF_INVITE_LIMIT`, `STAFF_INVITE_WINDOW_SECONDS` | Rate limits |
| `FULL_DOMAIN_FRONTEND` | The host name of the web app, instead of `PUBLIC_URL` |

## Reverse proxies

`TRUST_PROXY` says how many proxies stand between the internet and the backend: `true` for one, a
number for more. Compose sets `true` for its own nginx. Leave it unset if clients connect directly:
rate limits would otherwise believe any address a client claims. Count exactly: with a number that is too high
a client can add an address of its own choice, with one that is too low everybody shares the address of a proxy.
Rate limits count an IPv6 /64 network as one client.

## Other websites (CORS)

Use an HTTP or HTTPS origin for `PUBLIC_URL` and each entry in `CORS_ORIGINS`.
A port and a trailing slash are optional. Omit credentials, paths, query strings and fragments.
The API appends links to the public address, and browser permissions apply to the entire origin.

Browsers let only the web app (`PUBLIC_URL`, with `FULL_DOMAIN_FRONTEND` as a fallback) read the API. Add others to
`CORS_ORIGINS`, such as `https://www.example.com,https://app.example.com`; `*` is refused. The booking
widget, the mobile apps and servers need no entry. Development also allows HTTP on any port of `localhost` or `127.0.0.1`.

## Database TLS

By default, connections to remote public hosts use TLS with certificate and host name verification.

| Setting | Effect |
|---|---|
| `DATABASE_SSL_CA=/path/ca.pem` | Trust this authority instead of the public ones (also `PGSSLROOTCERT`, or `sslrootcert` in `DATABASE_URL`) |
| `PGSSLMODE=verify-ca` | Verify the certificate but not the host name |
| `PGSSLMODE=no-verify` | Encrypt without verifying. Anyone on the network path can read and change the traffic |
| `DATABASE_SSL=false` | No TLS. Default for local and private hosts |

`sslmode` in `DATABASE_URL` works like `PGSSLMODE`. `require` also verifies.

## External requests

With no optional variable set, the backend contacts no third party. The web app
loads Stripe, Turnstile, maps, analytics and error reporting only when their
value is set. The flag images and fonts are served locally.
