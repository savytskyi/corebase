<div align="center">
  <img src="docs/assets/corebase-app-icon.svg" alt="Corebase" width="80">
  <h1>Corebase</h1>
  <img src="docs/assets/barbershop/barbershop.gif" alt="Corebase. Big tech for little shops. For free. Animated pixel-art barbershop with customers waiting, getting haircuts, and paying." width="640">
  <p><strong>Open-source booking and business management platform</strong></p>
  <p>
    <a href="https://corebase.savytskyi.com">Website</a> ·
    <a href="#product-tour">Product tour</a> ·
    <a href="#quick-start">Quick start</a> ·
    <a href="#architecture">Architecture</a> ·
    <a href="#development">Development</a>
  </p>
  <br>
</div>

[![CI](https://github.com/savytskyi/corebase/actions/workflows/ci.yml/badge.svg)](https://github.com/savytskyi/corebase/actions/workflows/ci.yml)
![Node.js](https://img.shields.io/badge/Node.js-339933?logo=nodedotjs&logoColor=white)
![Koa](https://img.shields.io/badge/Koa-33333D?logo=koa&logoColor=white)
![Ember.js](https://img.shields.io/badge/Ember.js-E04E39?logo=emberdotjs&logoColor=white)
![Flutter](https://img.shields.io/badge/Flutter-02569B?logo=flutter&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-4169E1?logo=postgresql&logoColor=white)
![Redis](https://img.shields.io/badge/Redis-DC382D?logo=redis&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-2496ED?logo=docker&logoColor=white)
[![AGPL-3.0 License](https://img.shields.io/badge/License-AGPL--3.0-blue.svg)](LICENSE)

## About Corebase

Corebase is a self-hosted platform for barbershops, beauty salons, spas and other appointment-based businesses. It combines a management dashboard, public booking pages, an embeddable booking widget and a white-label mobile application for iOS and Android, backed by a shared API.

<table>
  <tr>
    <td align="center" valign="top" width="76.5%">
      <a href="docs/assets/bookings-dashboard.webp"><img src="docs/assets/bookings-dashboard.webp" alt="Seven appointments at three Juniper Studio locations in the web dashboard" width="100%"></a><br>
      <sub style="color: #818995"><em>Owner dashboard · Bookings</em></sub>
    </td>
    <td align="center" valign="top" width="23.5%">
      <a href="docs/assets/mobile-home.webp"><img src="docs/assets/mobile-home.webp" alt="Juniper Studio services and specialists in the mobile app" width="100%"></a><br>
      <sub style="color: #818995"><em>Mobile app · Home</em></sub>
    </td>
  </tr>
</table>

## Product tour

### Management dashboard

The dashboard covers day-to-day business operations: managing appointments, configuring services, organizing employee schedules and keeping track of customers.

Businesses can operate across multiple venues, assign employee roles and configure service availability and working hours individually.

<table>
  <tr>
    <td align="center" valign="top" width="74%">
      <a href="docs/assets/management.webp"><img src="docs/assets/management.webp" alt="Lena Hart’s eight appointments at Juniper SoHo and Juniper Tribeca, with services, clients and times" width="100%"></a><br>
      <sub style="color: #818995"><em>Owner dashboard · Employee bookings</em></sub>
    </td>
    <td align="center" valign="top" width="26%">
      <a href="docs/assets/mobile-stylist.webp"><img src="docs/assets/mobile-stylist.webp" alt="Lena’s public stylist profile in the mobile app" width="100%"></a><br>
      <sub style="color: #818995"><em>Mobile app · Stylist profile</em></sub>
    </td>
  </tr>
</table>

### Mobile application

A white-label Flutter application for iOS and Android that can be customized and built for individual businesses.

Customers can browse services, select employees, find available appointment times, manage their bookings and leave reviews.

<table>
  <tr>
    <td align="center" valign="top" width="33%">
      <a href="docs/assets/mobile-service.webp"><img src="docs/assets/mobile-service.webp" alt="Cut &amp; Style details with a haircut cover photo, price, duration and three specialist portraits" width="100%"></a><br>
      <sub style="color: #818995"><em>Mobile app · Service details</em></sub>
    </td>
    <td align="center" valign="top" width="34%">
      <a href="docs/assets/mobile-calendar.webp"><img src="docs/assets/mobile-calendar.webp" alt="December calendar with several available days and three appointment times with Lena Hart on December 28" width="100%"></a><br>
      <sub style="color: #818995"><em>Mobile app · Calendar</em></sub>
    </td>
    <td align="center" valign="top" width="33%">
      <a href="docs/assets/mobile-review.webp"><img src="docs/assets/mobile-review.webp" alt="Reviewing the $85 appointment before confirmation" width="100%"></a><br>
      <sub style="color: #818995"><em>Mobile app · Booking review</em></sub>
    </td>
  </tr>
</table>

See the [mobile guide](docs/mobile.md) for configuration and build instructions.

### Online booking

Each business has a public booking page where customers can compare services, prices and appointment lengths. Configure Mailgun for self-service email sign-in and registration, or enable Twilio Verify and Turnstile for phone sign-in.

<table>
  <tr>
    <td align="center" valign="top" width="73%">
      <a href="docs/assets/service-catalog.webp"><img src="docs/assets/service-catalog.webp" alt="Two rows of salon services at Juniper SoHo, each with a photo, price and duration" width="100%"></a><br>
      <sub style="color: #818995"><em>Customer website · Service catalog</em></sub>
    </td>
    <td align="center" valign="top" width="27%">
      <a href="docs/assets/mobile-booking.webp"><img src="docs/assets/mobile-booking.webp" alt="Choosing a stylist, date and payment method for Cut and Style" width="100%"></a><br>
      <sub style="color: #818995"><em>Mobile app · Booking</em></sub>
    </td>
  </tr>
</table>

The embeddable widget lets customers book directly on the studio’s website.

<p align="center">
  <a href="docs/assets/online-booking.webp"><img src="docs/assets/online-booking.webp" alt="The Corebase booking form embedded in Juniper Studio’s website with Cut and Style selected" width="960"></a><br>
  <sub style="color: #818995"><em>Studio website · Embedded booking form</em></sub>
</p>

<sub>These screenshots use fictional studio, staff and appointment data with AI-generated photography. Select an image to view it at full size.</sub>

## What's included

| Feature | Description |
| :--- | :--- |
| **Appointment management** | Create and manage appointments, track booking history and coordinate bookings across employees and venues. |
| **Scheduling & availability** | Individual working hours, venue-specific schedules, service availability and database-level prevention of overlapping appointments. |
| **Multi-business & multi-venue** | Independent businesses, multiple locations, shared services and business-scoped access. |
| **Service management** | Configure service catalogs, prices, durations, eligible employees and venue availability. |
| **Team management** | Employee invitations, roles, permissions, venue assignments and individual schedules. |
| **Customer management** | Customer profiles, appointment history and reviews. |
| **Online booking** | Business-specific public booking pages with service selection, employee selection and available appointment times. |
| **Embeddable booking widget** | Integrate the customer booking flow into an existing business website. |
| **White-label mobile app** | Customizable Flutter application for iOS and Android with service browsing, booking management and reviews. |
| **Cash payments** | Record cash bookings, receipts and transaction history without an external payment provider. |
| **Online payments** | Optional Stripe Connect integration for card payments, connected-account onboarding, payouts and refunds. |
| **Messaging & notifications** | In-app customer messaging and notifications, with optional email and mobile push delivery. |
| **Customer authentication** | Email sign-in through Mailgun or phone verification through Twilio Verify and Cloudflare Turnstile, when configured. |
| **Self-hosting** | Run the platform on your own infrastructure with Docker Compose, database migrations and documented backup and restore procedures. |

## Quick start

You'll need Docker with Compose v2 and approximately 4 GB of memory available for the web build.

Clone the repository and work from its root:

```sh
git clone https://github.com/savytskyi/corebase.git
cd corebase
cp -n .env.example .env

# Edit .env and set DATABASE_PASSWORD to a strong, unique value.

docker compose up -d --build
docker compose ps
```

Open [localhost:8080/signup](http://localhost:8080/signup) to register your first account.

Follow the [first-account setup](docs/self-hosting.md#first-account) and [first booking walkthrough](docs/self-hosting.md#first-cash-booking) to configure a venue, create a service, set up an employee schedule and make your first booking.

The default installation runs locally and supports staff-created cash bookings without external providers. For public access, HTTPS and optional integrations, follow the [self-hosting guide](docs/self-hosting.md).

## 📜 Project History

Corebase was originally developed as a commercial white-label booking and business management platform under MOVA.IO.

The project has undergone several generations of development, covering backend infrastructure, web dashboards, mobile applications, booking systems, payments, and business management workflows.

| Period | Milestone |
| :--- | :--- |
| 2020 | Initial commercial product development |
| 2020–2024 | Commercial product development and evolution |
| 2026 | Modernization and preparation for open-source distribution |
| December 2026 | Public open-source release |

Following the commercial phase, Corebase was reworked and released as an independent, self-hosted open-source platform.

The public repository begins with a clean Git history. Earlier commercial development history, private configurations, and internal materials are not included.

## Architecture

Corebase is a monorepo with a shared Koa API, an Ember web application and a Flutter mobile client. PostgreSQL stores business and booking data, while Redis handles rate limiting. External providers are configured as needed.

<img src="docs/assets/architecture.svg" alt="Corebase system architecture" width="960">

The default Docker Compose deployment includes Nginx to serve the web application and route API requests. No separate Nginx installation is required. Public deployments use an external HTTPS reverse proxy of your choice.

### Under the hood

- **One API, multiple clients.** The Ember web applications and Flutter mobile app share a JSON:API-style HTTP API. Clients discover enabled integrations through the API.
- **Booking integrity at the database level.** Booking updates are transactional. PostgreSQL exclusion constraints prevent overlapping active appointments for the same employee, including concurrent writes.
- **Business-scoped access.** Membership, roles and scoped queries govern access to management operations and private business records.
- **Server-owned payment state.** Payment claims, provider idempotency keys and deduplicated Stripe events protect payment processing against retries.

Read more about the [architecture and integrations](docs/architecture.md), [API](backend/README.md) and [booking availability rules](docs/booking-availability.md).

### Technology stack

| Component | Technologies |
| :--- | :--- |
| Backend | Node.js, Koa, Knex |
| Data storage | PostgreSQL, Redis |
| Web | Ember.js |
| Mobile | Flutter, Dart, Hive |
| Payments | Stripe Connect (optional) |
| Deployment & CI | Docker Compose, Nginx, GitHub Actions |

### Repository structure

| Path | Description |
| :--- | :--- |
| [`backend/`](backend/) | API, business logic, payments and database migrations |
| [`frontend/`](frontend/) | Management dashboard, booking pages and embeddable widget |
| [`mobile/`](mobile/) | White-label iOS and Android application |
| [`docs/`](docs/) | Architecture, hosting, configuration and development guides |
| [`compose.yaml`](compose.yaml) | Self-hosted web stack |

## Development

See the [local development guide](docs/development.md) for environment setup, database migrations and development commands, and the [mobile guide](docs/mobile.md) for native builds.

### Testing

```sh
make lint test
make setup-mobile check-mobile
make test-integration
```

Corebase includes backend integration tests, API contract tests, Ember browser tests, Flutter tests and cross-application workflows against the real API.

The [CI pipeline](.github/workflows/ci.yml) verifies booking behavior, business isolation, API contracts, production web builds, Flutter analysis and native mobile builds.

Integration tests use disposable PostgreSQL and Redis instances, with external providers replaced by test doubles.

## Documentation

- [Self-hosting](docs/self-hosting.md)
- [Configuration](docs/configuration.md)
- [Architecture](docs/architecture.md)
- [API reference](backend/README.md)
- [Booking availability](docs/booking-availability.md)
- [Booking write invariants](docs/booking-invariants.md)
- [Payments](docs/payments.md)
- [Database and backups](docs/database.md)
- [Mobile application](docs/mobile.md)
- [Local development](docs/development.md)

## Contributing

Bug reports, feature requests and contributions are welcome. Include the affected application, version or commit, and reproduction steps when reporting bugs. For code contributions, follow the [contribution guide](CONTRIBUTING.md) and include relevant tests. Contributors keep their ownership and additionally license their own work under Apache-2.0, see the [contribution terms](CONTRIBUTION_TERMS.md).

For vulnerability reports, follow the [private reporting process](SECURITY.md).

## License

Copyright © 2020–2026 Kyrylo Savytskyi

Corebase is licensed under the [GNU Affero General Public License, version 3 only](LICENSE) (AGPL-3.0-only). Bundled third-party material retains the terms listed in the [third-party notices](THIRD_PARTY_NOTICES.md). [NOTICE](NOTICE) covers attribution and trademarks.

Self-hosting and commercial use are permitted under the AGPL. [Commercial use](COMMERCIAL.md) also describes alternative arrangements with MOVA.IO d.o.o.

If you run a modified Corebase over a network, prominently offer its Corresponding Source to users who interact with it, including customers using your booking pages and staff using your dashboard.

---

<div align="center">
  Built by <a href="https://github.com/savytskyi">Kyrylo Savytskyi</a>
</div>
