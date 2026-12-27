# Payments

Card payments are optional. New card work requires a Stripe secret key and the connected-account
webhook signing secret for the current environment. A business also needs an eligible connected
account and supported currency before it can disable cash for customers. Staff can still agree on cash.
Existing refunds, cancellation and reconciliation can continue with the credentials each operation needs. Management can record a cash payment, once per booking; a booking is
paid either in cash or by card.

The money goes from the customer to the business's Stripe account. There is no application fee, and nothing
is sent to the authors of Corebase. Stripe keys, webhooks and payment data belong to whoever runs the installation.

## Stripe Connect accounts

- The operator has one Stripe account enabled for Connect (`STRIPE_SECRET`, plus its publishable key in the
  web and mobile builds).
- Each business that wants cards onboards its own **Custom** connected account through Stripe's hosted form.
- Charges, saved cards, refunds, payouts and balances are on that connected account (direct charges).

Corebase uses the legacy Custom connected account type. The operator is responsible for negative balances and must confirm that its Stripe platform can onboard Custom accounts before enabling card checkout. See [Stripe’s connected account documentation](https://docs.stripe.com/connect/accounts).

## Setup

Use test keys (`sk_test_`, `pk_test_`) until a full payment and refund has been tried.

1. Enable Connect in the Stripe dashboard.
2. Add an event destination for **connected accounts** at `<api>/api/v1/stripe/connect` with:
   `charge.succeeded`, `charge.refunded`, `refund.created`, `refund.updated`, `refund.failed`,
   `payment_intent.payment_failed`, `account.updated`.
   Put its secret in `STRIPE_WEBHOOK_SECRET_CONNECTED_ACC`.
3. In development the endpoint uses `STRIPE_WEBHOOK_SECRET` instead.

## Client contract for cash

For a customer cash booking, send the amount shown at checkout as
`data.attributes.amount_in_cents` on `POST /bookings`. If the current catalogue total differs,
the API returns HTTP 409 with `code: "booking_price_changed"` and
`quote: {"amount_in_cents": 6500, "currency_code": "usd"}` alongside the usual error fields.
The quote uses integer minor units and the business currency code in lowercase, or null if a legacy
business has no currency code. Nothing has been booked. Show the revised total and retry with that
amount only after the customer accepts it. A caller that omits the amount receives current pricing.
Staff booking and management overrides retain their existing semantics.

Use the booking's `payment_state` for current status. When it is `cash`, display Cash as the
effective method even if `payment_method_type` is `card`. For older API responses without a state,
fall back to the original method. A cash receipt exists only when the booking's transaction
relationship contains a transaction whose `payment_method_type` is `cash`. Read that transaction's
`user_id` for the recorded payer. An ordinary change of customer is allowed before settlement.
An active payment or cash receipt prevents reassignment.

## Guarantees

- Amount and currency are read from the booking and the business. A client names the booking and the price its
  customer has seen (`amount_in_cents`); if the booking costs something else, nothing is charged (409).
- A booking that is paid in cash, or was cancelled, is not charged. This is checked again under a lock right
  before the card is.
- Card checkout supports AUD, CAD, CHF, EUR, GBP, NZD and USD. All use two-decimal minor units. Stripe may apply
  country, card network and minimum amount rules. Onboarding requests `card_payments` and `transfers`, and checkout
  checks current `charges_enabled` and the `card_payments` capability before accepting new card work.
- Currency and its display symbol are locked once the business has a service, booking or transaction. This preserves
  outstanding quotes and stored amounts. Existing businesses can still read records in legacy currencies and continue
  taking cash if enabled. A business using a legacy currency needs a new business under a supported currency for cards
  if its currency settings are already locked.
- A booking can be claimed by one card payment at a time (unique column), so parallel requests charge once.
- A webhook event is applied once, and only to payments of the account that sent it. One that could not be
  applied is answered with an error, so Stripe sends it again. Account events refresh current Stripe state.
  Capability loss stops new card work. Customers of a card-only business cannot submit paid bookings until the
  business enables cash or Stripe restores card capability. Existing payments can still be reconciled, expired or refunded.
- Refunds happen when a booking is cancelled, by management or by its customer. After the appointment has
  started only management can cancel a card-paid booking.

- A refund counts once Stripe says it succeeded, whoever made it. One that fails is shown as failed, and cancelling
  the booking again makes a new one.
- What was given back stays given back: late answers and events of Stripe do not turn it into a payment.

## Where a payment stands

The server works it out in `backend/models/bookings/payments.js` and sends it with every booking as `payment_state`.
The apps show it and do not work it out themselves.

| `payment_state` | Meaning |
|---|---|
| `cash` | Paid, or to be paid, at the venue |
| `unpaid` | To be paid by card |
| `processing` | Charged; the event of Stripe has not arrived yet |
| `paid` | Charged, and reported by Stripe. Also after a partial refund |
| `refund_pending` | A refund of everything was made; Stripe has not finished it |
| `refunded` | Everything was given back, by a cancellation or in the Stripe dashboard |
| `refund_failed` | Cancelled, but the business still has the money |
| `not_charged` | Cancelled before anything was charged |

Refunds are stored one by one in `payment_refunds`, so the order and the number of events do not matter.

## Bookings that are not paid in time

A booking is saved before it is paid, so a failed payment leaves an unpaid booking. The customer can try again,
use another card, choose cash or cancel until `PAYMENT_HOLD_MINUTES` (30) are over (`bookings.payment_due_at`).
Then the server cancels the booking, the time is free again, and the employees are told as with any cancellation.
Customers get no email; both apps show the limit, and later that the booking was not paid in time. `0` turns this off.

- Never cancelled: cash bookings, free ones, bookings that took money in any way (also if it was given back),
  appointments that have begun, and bookings from before this existed.
- When staff change the time or the price, or ask for a card instead of cash, the full time to pay starts again.
  Customers can not extend it.
- A payment that was started and not finished, such as an open 3-D Secure window, is cancelled at Stripe first.
  If it went through after all, or Stripe can not be reached, the booking stays and is looked at again.
- The backend checks once a minute (`backend/models/bookings/expiry.js`). While it does not run nothing expires;
  it catches up when it starts.

## Closing an account

When somebody deletes their own account, all their appointments that have not started are cancelled first, at every
business, exactly as if they had cancelled each one: card payments are refunded in full and the times are free.

- If a refund does not work, or a payment is still being processed, the account is not deleted and the person is told.
  Bookings cancelled until then stay cancelled; deleting the account again goes on with the rest.
- Appointments that have started, and past ones, stay as they are, with their payments.
- Cash that was recorded in advance is for the business to give back.
- The appointments an employee was to carry out belong to other customers. They stay, for the business to give to a
  colleague. A business that removes somebody from its members cancels nothing either.
- Nobody can book for a closed account.

## Not covered


- Partial refunds are stored but not shown. Disputes are handled in the Stripe dashboard only.
- Prices and quotes remain stored in hundredths. New JPY card payments are refused. Historical Stripe payments
  are refunded against their original intent and amount.
- Charges made before the self-hosted upgrade with an application fee keep that fee on the platform account.
- Apple Pay and Google Pay are not implemented.

## Still to be verified with Stripe test mode

Nothing here has been run against Stripe itself. The tests use a fake (`backend/tests/fake_stripe.js`), written from
Stripe's documentation: [idempotency](https://docs.stripe.com/api/idempotent_requests),
[refunds](https://docs.stripe.com/refunds), [webhooks](https://docs.stripe.com/webhooks) and
[payment intents](https://docs.stripe.com/payments/paymentintents/lifecycle). Before taking real money, try the following
with test keys, a connected test account and [test cards](https://docs.stripe.com/testing).

Not described in Stripe's documentation, so the fake is an assumption:

- [ ] A second full refund is accepted after the first one failed. Card `4000 0000 0000 5126`: the refund succeeds and
      fails later. Cancel the booking, wait for `refund.failed`, then use "Try the refund again".
- [ ] The amount that a second refund returns when the first one failed or was partial.
- [ ] The answer to a refund while another one is running, and after the charge was refunded in the dashboard
      (`charge_already_refunded` is expected).
- [ ] The answer to cancelling a payment that succeeds at that moment.
- [ ] The error for a connected account whose `card_payments` capability is not active.

Described, but only tried with the fake:

- [ ] Card `4242 4242 4242 4242` in web and mobile: `processing`, then `paid` once `charge.succeeded` arrives.
- [ ] Card `4000 0025 0000 3155` (3-D Secure) in web and mobile: approve, refuse and close the window. Approving charges
      once, without a second confirmation.
- [ ] Card `4000 0000 0000 9995` (declined): the booking stays unpaid and another card works.
- [ ] A refund that stays pending (card `4000 0000 0000 7726`): `refund_pending`, then `refunded`.
- [ ] A full and a partial refund in the dashboard of the connected account: `refunded`, and still `paid`.
- [ ] The event destination receives all events listed under Setup, for connected accounts, with the version of
      the API that the Stripe account uses. None is fixed in the code.
- [ ] Onboarding an account in every country you offer, then saving and charging a card there.
