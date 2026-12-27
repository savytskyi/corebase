# Corebase API

The Koa API uses Knex, PostgreSQL and Redis. See the [local development guide](../docs/development.md) to start it.

Owners can register and configure businesses directly. The API scopes private business data to a business and checks the caller’s membership and role.

## Layout and ownership

Dependencies point one way: `routes` -> `models` -> `emails`, `utils`, with no import cycles, and only
`models` use the database (`tests/architecture.test.js` checks this). The one exception is `utils/authz.js`,
which reads roles from it.

| Path | Owns |
|---|---|
| `routes/<resource>` | HTTP only: the schema of each writable endpoint, status codes, JSON:API response body |
| `models/<resource>` | Permissions, rules and queries of one resource; takes validated values, returns rows, throws `utils/errors.js` |
| `models/memberships.js` | Who belongs to a business: `user_businesses`, `invites` |
| `models/staff_links.js` | `user_venues`, `user_services`, `service_venues` |
| `models/relations.js` | Sideloading people, venues and services |
| `models/stripe_events/` | What each Stripe webhook event changes |
| `models/users/` | Accounts: sign-in, signup, invitations, listing, profile |
| `controllers/users/auth.js` | Reads the session of a request |
| `emails/` | The text of every email (`templates.js`) in one layout (`layout.js`) |
| `utils/authz.js` | The only definition of roles and permission checks |
| `utils/visibility.js` | What each kind of viewer may see |
| `utils/errors.js` | The errors a client may see, each with its status |
| `utils/validation.js` | Shared field rules (zod) and their messages; a schema is also the allowlist |
| `utils/stripe.js` | The Stripe client |
| `utils/log.js` | `logError` logs; `reportError` also tells the error reporting service. Both redact recognized personal data, credentials and tokens |
| `utils/fatal.js` | Ends the process after an error nobody caught, logged and reported in the same way |
| `utils/http.js` | The one place that turns an error into a response, and request body parsing |

### Errors

Every failed request answers `{status: 'error', error: 'all messages', errors: ['message', ...]}`,
with a `code` where a client can do something about it (the second argument of `ForbiddenError`):

| Status | When | Throw |
| --- | --- | --- |
| 400 | Invalid input, wrong credentials or code, declined card | `ValidationError`, `PaymentError` |
| 401 | No valid session. Clients sign out on it, so nothing else may answer 401 | `UnauthorizedError` |
| 403 | Signed in, but not allowed | `ForbiddenError` |
| 404 | No such record, or none this person may know about | `NotFoundError`, `found(value)` |
| 409 | Conflicts with what exists: taken address, handle or time | `ConflictError` |
| 413, 429 | Body too large, too many attempts | |
| 500 | Anything else. Logged and reported; the client only sees "Internal server error" | any other error |
| 503 | Something this server needs is not configured or can not be reached | `UnavailableError` |

Do not catch errors in routes. A message in one of these classes is shown to people: never put a
library's message in it.

The three modules at the top of `models/` import no resource model; put anything two
resources need there. Writes that touch several rows run in one transaction, and
calls to Stripe, mail and push happen outside it. Everything inside a transaction is given `trx`, also the
functions of `utils/authz.js`: a query that takes a second connection from the pool can stop the whole server
once every connection is held by such a transaction. The tests fail when one does.

## Lists

Bookings, customers and transactions can be many, so `utils/pagination.js` divides them into pages:
`?page=2&page_size=50` (at most 200) is answered with `meta: {page, page_size, total}`. A list filters and
sorts in its query, before the page is taken, and its order ends with the id. Clients never filter or sort a
page themselves.

| List | Filters | Order |
| --- | --- | --- |
| `/bookings` | `venue_id`, `customer_id`, `employee_id`, `service_id`, `payment` (cash, paid, waiting), `start_from` and `end_to`, `end_from` (not over by then), `reviewable=true` | `sort` (date, venue, customer, service, employee) and `order` (asc, desc); the latest first |
| `/users` | roles, `venue_id`, `service_id`, `search`, `user_filter[name][condition]` and `[value]` | name |
| `/transactions` | | the latest first |

`/users?is_employee=true`, and the same for managers, admins and owners, is always complete: booking pages
need everybody.

Every other list is complete and ordered by id. A list that names several filters applies all of them.

Venues, services and reviews are public: booking pages read them without signing in.

## Changing a booking

`PATCH /bookings/:id` changes a booking as a whole, in one transaction. With `data.booking_items` (the shape
`POST` takes, plus the `id` of each stored item) these become its services: an item with an id is changed, one
without is added, and stored ones that are left out are removed. The times of the booking then follow its items.
Without `booking_items`, a new `start_at` moves every item and a new `end_at` alone resizes the last one.

- The price changes by what the services differ, unless management sends another one. A paid booking keeps its
  price and payment type.
- Employees may add services, and change the time, person and comments of the ones there are. Taking one off needs a
  manager, and so does putting another in its place, here or with `PATCH /booking-items/:id`. A customer may only write comments and
  switch an unpaid booking to cash.
- `GET /bookings/get/available?except_booking_id=` counts the time of the booking being moved as free. Staff only.

## Optional services

`GET /features` reports installation readiness for email, SMS, the security check, card payments, social sign-in, image uploads and push. See `utils/features.js` for the flags and [self-hosting](../docs/self-hosting.md#what-works-with-which-services) for provider setup.

## Tests

`yarn lint` and `yarn test` need no services. `yarn test:security` starts a throwaway PostgreSQL
and Redis and runs everything under `tests/security`, `tests/booking` and
`tests/contract`. The contract snapshot records what each endpoint answers. If you
change that on purpose, review the difference and run
`UPDATE_SNAPSHOT=1 yarn test:security tests/contract`.
