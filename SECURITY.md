# Security

Report vulnerabilities through **Security → Report a vulnerability** on GitHub.
Include the affected version or commit, the impact and reproduction steps.
If private vulnerability reporting is unavailable, contact the repository
owner privately. Keep credentials and personal data out of reports.

## Known limitations

Accounts and sign-in

- **A session is trusted for 15 minutes after signing in.** Until then it can change the password, email address,
  phone number or payout accounts, open Stripe's onboarding, or close the account, without the current password.
  Later these need the password or a new sign-in. Everything else, including saved cards and staff, needs only a
  valid session, which lasts 30 days (`TOKEN_TTL_SECONDS`).
- **Inviting tells management whether an address has an account:** the answer is different. Each inviter can
  add 100 people an hour (`STAFF_INVITE_LIMIT`). Trying to confirm a phone number or address that is confirmed
  elsewhere is also refused, but only after entering the code sent to it.
- **Sign-in limits can be used against somebody.** Ten wrong attempts on an account within 15 minutes, from any
  network, also stop its owner until the time is over. Other ways to sign in and open sessions go on.
- **Limits per network** treat everybody behind one IPv4 address, or one IPv6 /64, as one client. An attacker with
  many networks is only held by the limits per account.
- **Invitation links work for 7 days,** until used or until the person is removed.
- **A device gets push messages for whoever signed in on it last.** If somebody's session merely runs out, it goes
  on getting theirs until they sign out or somebody else signs in.
- **There is no second factor**, and nobody is told by email when a password or address changes.
- **Accounts that were confirmed before** a signup link asked for the password are not checked again.

Data of a business

- Names and photos of staff, reviews, venues and services are public, for customers to choose from.
- Staff see at which times a colleague is busy at another business, not why.
- People who leave a business lose access to its conversations at once; what they wrote stays.

Uploads

- An image is recognised by its first bytes, and stored with the matching type and a random name. It is not
  decoded or re-encoded: a damaged or crafted file with a valid beginning is stored as it is, and location data in
  photos is kept. Serve the bucket from a host of its own, not from that of the web app.

Logs and telemetry

- Email addresses, phone numbers, tokens and the values of failed queries are removed from error messages before
  they are logged or reported, also when an error ends the process or a migration fails at startup. This works by
  pattern, so names or free text quoted by a provider can remain. `knex` run by hand prints errors as they are.
- The web server's access log has no queries, addresses or one-time codes, but it has client IP addresses. Its
  error log quotes the whole request line when the backend can not be reached. A proxy in front has its own log:
  leave out queries and everything below `/signup/code/`, `/invite/` and `/customer/<handle>/signup/`.
- Mixpanel, when configured, receives names, email addresses and phone numbers. The other services get user ids.

Deployment

- `TRUST_PROXY` must be the exact number of proxies. If it is too high, clients can choose their own address and
  avoid the limits per network; if it is too low, everybody shares one limit. The server can not notice either.
- The Compose web server believes `X-Forwarded-For` from private addresses. Only a proxy on the same host or
  network may reach it.
- `NODE_ENV=development` accepts `111111` as any SMS code and lets pages on `localhost` read the API.
