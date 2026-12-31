# Self-hosting with Docker Compose

Requirements: Docker with Compose 2.17 or newer, about 4 GB of memory to build the web app.

## Install

    cp -n .env.example .env

Set a unique `DATABASE_PASSWORD`. Keep `PUBLIC_URL=http://localhost:8080` for the default local install, or set it to the full public HTTPS origin before building for deployment.

    docker compose config -q
    docker compose up -d --build
    docker compose ps
    docker compose logs backend

Compose starts PostgreSQL, Redis, the backend (which migrates the database first)
and nginx, which serves the web app and forwards `/api/v1/` to the backend. Only
nginx is published, on `HTTP_BIND` (default `127.0.0.1:8080`). Once the backend
finishes migrating, `curl -fsS http://localhost:8080/api/v1/features` should return
the installation’s feature flags.

## TLS

Put a TLS proxy (Caddy, nginx with certbot, a load balancer) on the same host in
front of `HTTP_BIND`. It must overwrite `X-Forwarded-For` with the client address
and set `X-Forwarded-Proto`. Then set `PUBLIC_URL=https://your.host` and run `docker compose up -d --build`.

Do not publish the Compose port directly to the internet: it has no TLS, and it
trusts `X-Forwarded-For` from private addresses, which Docker Desktop uses for
every connection.

## What works with which services

| Configure | Enables | Without it |
|---|---|---|
| The required variables | Server, businesses, services, schedules, staff-created cash bookings | Does not start |
| Mailgun | Signup confirmation, staff invitations, customer email sign-in, password recovery and booking mail | Use the local walkthrough for initial owner and staff setup |
| Twilio Verify and Turnstile | SMS sign-in and phone verification | Customers can use email sign-in when Mailgun is configured |
| [Stripe Connect](payments.md) | Card checkout and connected-account payouts | Cash bookings |
| S3 compatible storage | Image uploads | Uploads refused |
| Firebase | Mobile push delivery | In-app notifications remain available |
| Apple, Google or Facebook | Optional mobile social sign-in | Customers use the other configured sign-in methods |

The web and mobile apps ask the server what it has (`GET /features`) and hide or explain what is missing.

Configure Mailgun before opening owner signup. For SMS on the web, set the Turnstile site key in the web build. For SMS on mobile, the API also needs the site key and its hostname must be allowed by the Turnstile widget. See the [mobile guide](mobile.md) for client setup. Without a Google Maps key, venues can be saved using a street address.

## First account

Register at `/signup`. With Mailgun configured, follow the emailed link. For a local demo without email, use a test address you control. Read its one-time code from your own database and open
`<PUBLIC_URL>/signup/code/<email>/<code>` within 10 minutes. Either way the page asks for the
password you registered with:

```sh
docker compose exec db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB"'
```

```sql
SELECT one_time_email_password FROM users WHERE email = 'owner@example.test';
```

Substitute the address you registered and URL-encode it in the link. Treat the code as a credential.

## First cash booking

After confirming the owner account, create a business, a venue and a service.
Invite an employee from the dashboard and have them accept the invitation.
With Mailgun enabled, they can follow the link in their email.

For a local demo without email, use a test employee address that you control.
Look up that invitation on your own database, substituting the address you
used:

```sh
docker compose exec db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB"'
```

```sql
SELECT invites.business_id, invites.invite_code
FROM invites JOIN users ON users.id = invites.user_id
WHERE users.email = 'staff@example.test' AND invites.invite_accepted = false;
```

Open `<PUBLIC_URL>/invite/<business_id>/<email>/<invite_code>` in a separate
browser session and create the employee account. Treat the invitation URL
like a password.

In the owner dashboard, check that the employee and service are assigned to
the venue. Open the employee’s **Schedule** tab, pick the venue and add
working hours. Open **Bookings → Create Booking**, select or create a
customer, choose the service and an available time, and book with cash.

## Business legal documents

Publish your business’s terms and privacy policy under **Legal Documents**
in the dashboard before opening bookings to customers. New businesses start
with empty documents. If you are upgrading an existing deployment, review
the documents already saved for each business and replace old default text
with the business’s approved terms and policy.

## Optional files

Firebase service account: mount it into the backend and point
`FIREBASE_SERVICE_ACCOUNT_PATH` at it, in an untracked `compose.override.yaml`:

    services:
      backend:
        volumes:
          - ./secrets/firebase.json:/run/secrets/firebase.json:ro

The container runs as user `node` (uid 1000), which must be able to read it.

## Upgrade

Back up (see [database](database.md)), update the source, then
`docker compose up -d --build`. Migrations run on start. To roll back past a
migration, restore the backup.

## If you pass on images

Running Corebase for your own business needs nothing from this section. If you modify it and let others use it over a network, offer them the source of your version, see the [license section](../README.md#license).

Both images contain `LICENSE`, `NOTICE` and `THIRD_PARTY_NOTICES.md` in `/usr/share/doc/corebase/`. The packages of the API keep their license files in `/app/node_modules`. About 25 of them ship none and only name their license in `package.json`, or in the readme for `pause`. Add those texts when you pass on the image. The web image serves the notices of the web app at `/third-party-licenses/`. `npm-packages.txt` there covers every installed npm package, including build tools that are not in the bundle.

To build an image without Compose, name the folder with these files:

    docker build --build-context legal=. ./backend

If you give images to others, for example through a public registry, you also have to provide what the images do not contain:

- **The Corresponding Source of Corebase** for exactly that image, under section 6 of the AGPL: the source with your changes, the lockfiles, both Dockerfiles, `compose.yaml` and the build settings. Publish the commit next to the image and keep it available as long as the license asks.
- **The source and license texts of the base images.** The API uses `node:24-bookworm-slim` (Debian), and the web app uses `nginx:1.28-alpine` (Alpine). Both contain GPL and LGPL programs. Debian keeps its notices in `/usr/share/doc`. Alpine mostly leaves license texts out. Record the image digests, and get the matching source packages from the distributions.
- **PostgreSQL and Redis** if you ship them too. Compose downloads their official images unchanged. They have their own terms.

The project publishes no images itself.

## Security notes

- Anyone who can reach `/signup` can register a business. There is no approval
  step; block `POST /api/v1/users/signup` at your proxy for a private instance.
- Never set `NODE_ENV=development` on a reachable host: it accepts `111111` as any SMS code.
- Read [SECURITY.md](../SECURITY.md) for known operational limitations.

## Notification delivery

The API saves the notification and its recipients before contacting mail or push providers. The recipient list shows
whether an attempt is pending, accepted by a provider, failed, interrupted before sending, or has an unknown outcome.
Provider acceptance records the provider's acknowledgement. Recipients can independently mark their in-app copy as read.

An attempt left open for 15 minutes becomes actionable on the next recovery pass. The API checks on startup and once
a minute in batches of up to 1,000 recipients. Review interrupted recipients for resending. Check with the recipient
or provider before resending an unknown outcome, since the provider may already have accepted the message.
