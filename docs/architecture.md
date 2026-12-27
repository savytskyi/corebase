# Architecture and integrations

The [Compose stack](../compose.yaml) publishes nginx. nginx serves the Ember static build, handles web routes with an index fallback and forwards `/api/v1/` requests to Koa. Koa validates its configuration and applies Knex migrations on startup. The Compose file uses one API replica. PostgreSQL persists business and booking records in a named volume. Redis handles rate limiting. The Flutter customer app builds separately and points to the same API.

The embed script is served from `/api/v1/businesses/:handle/script.js`. It adds a button to another site and loads the business’s booking flow in an iframe on the Corebase origin. The [web app guide](../frontend/README.md) covers build-time configuration.

The API routes validate requests and shape responses. Models own business rules and queries. The [API guide](../backend/README.md#layout-and-ownership) describes these boundaries and the test that checks them. The [availability guide](booking-availability.md) explains venue-local time and scheduling constraints. The [payments guide](payments.md) covers booking state, webhooks and test-mode acceptance.

## Optional providers

| Integration | Purpose |
| :--- | :--- |
| Mailgun | Signup confirmation, staff invitations, customer email sign-in and booking email |
| Twilio Verify and Cloudflare Turnstile | SMS sign-in and phone verification |
| Stripe Connect | Card payments, connected-account onboarding, webhooks and refunds |
| S3-compatible storage | Image uploads |
| Firebase | Push notifications and optional mobile services |
| Google Maps | Venue maps |

Configure the services you intend to use. The [configuration guide](configuration.md) explains what belongs on the server and what ships in the clients. The [self-hosting guide](self-hosting.md) describes the provider-free owner setup, HTTPS, and notification delivery. See the [database guide](database.md) for backup and restore.

The README shows the current Ember and Flutter applications with a fictional studio, staff and bookings. The booking widget is embedded in a locally created studio page. The Flutter screens use synthetic responses from the app's widget test harness.

Widget script URLs accept a numeric business ID or a non-numeric handle. Use the ID-based snippet
from the dashboard, especially for a business with a legacy numeric handle. From the backend directory,
run `node scripts/find-ambiguous-handles.js` with your database settings to list legacy handles that
the widget can read as IDs. Each line identifies the business, the numeric interpretation and the
business currently selected by the widget. Change any affected handles explicitly in Business Details.
