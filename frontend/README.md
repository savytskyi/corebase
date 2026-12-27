# Corebase web app (self-hosted)

Ember 5 client for the Corebase booking platform: business dashboard, owner
signup and onboarding, customer booking app and the embeddable booking widget.

## Prerequisites

Node.js 24, Yarn 1, and a running
[backend](../backend). Chrome is needed for tests.

## Setup

```sh
yarn install --frozen-lockfile
yarn start                      # http://localhost:4200
```

## Configuration

Configuration is read at build time from environment variables, or from `frontend/.env`
(see `config/environment.js` and `../.env.example`); rebuild after changing it. Everything ends up in
the public JavaScript bundle, so never put a secret there.

| Variable | Default | Purpose |
| --- | --- | --- |
| `API_HOST` | `http://localhost:3000` | Backend origin |
| `API_PREFIX` | `api/v1` | API path prefix |
| `FRONTEND_HOST` | `http://localhost:4200` | Public URL of this app, used in booking links |
| `BRAND_NAME` | `Corebase` | Name shown in the UI |
| `SUPPORT_EMAIL` | empty | Contact address shown where help is offered |
| `STRIPE_PUBLISHABLE_KEY` | empty | Public key for optional Stripe checkout |
| `TURNSTILE_SITE_KEY` | empty | Bot protection for SMS verification |

Optional third-party services are off, and nothing is loaded from them, unless
set: `MIXPANEL_TOKEN` (`MIXPANEL_API_HOST`), `ROLLBAR_ACCESS_TOKEN`
(`ROLLBAR_ENDPOINT`), `FIREBASE_CONFIG` (JSON), `META_PIXEL_ID`,
`GOOGLE_MAPS_API_KEY` (venue maps), `IPINFO_TOKEN` (phone country guess).

## Payments

Cash bookings work for every new business without a Stripe account. Card
payments require `STRIPE_PUBLISHABLE_KEY` here, Stripe configured on the
backend, and the business completing Stripe Connect verification under
Business Verification.

## Build and test

```sh
yarn build        # production build in dist/
yarn lint         # templates and JavaScript
yarn test:ember   # ignores .env, so no third-party service is configured
```

Serve `dist/` with an `index.html` fallback for web routes. Set `API_HOST` to the browser-accessible API origin, and set `FRONTEND_HOST` to the public web origin. Forward the API path if you serve both on one origin. For separate origins, see [CORS configuration](../docs/configuration.md#other-websites-cors).
