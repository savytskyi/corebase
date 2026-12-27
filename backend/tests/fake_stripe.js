'use strict';
// A stand-in for Stripe that behaves like the real one where it matters to payments:
//
// - Idempotency: a known key gets the first response again, errors included, whatever has happened
//   since; other parameters are refused; a request that is still running answers 409.
//   https://docs.stripe.com/api/idempotent_requests
// - Payment intents confirm automatically: after 3-D Secure they are charged without another
//   request, and one that has succeeded can not be cancelled.
//   https://docs.stripe.com/payments/paymentintents/lifecycle
// - Refunds can be pending, and can fail, also after they succeeded. Nobody gets back more than
//   they paid. https://docs.stripe.com/refunds
// - Events are only collected (`events`): a test delivers them when, how often and in whatever
//   order it likes, because Stripe does so, too. https://docs.stripe.com/webhooks
// - Payment method types need a capability of the connected account. Only those that onboarding
//   asks for are active. https://docs.stripe.com/connect/account-capabilities
//
// `behaviour` may be changed at any time:
//   card: 'succeeds', 'declined', 'asks' (3-D Secure) or 'processing'
//   refund: the status of new refunds, or 'refused' for an error
//   lose: names of requests, such as 'refunds.create', whose response gets lost
const CAPABILITIES = {card: 'card_payments', sepa_debit: 'sepa_debit_payments', bancontact: 'bancontact_payments', ideal: 'ideal_payments'};
const CANCELLABLE = ['requires_payment_method', 'requires_capture', 'requires_confirmation', 'requires_action'];

function stripeError(type, statusCode, message, code) {
    return Object.assign(new Error(message), {type, statusCode, code});
}
const invalid = (message, code) => stripeError('StripeInvalidRequestError', 400, message, code);

module.exports = function fakeStripe(h, options = {}) {
    const behaviour = {card: 'succeeds', refund: 'succeeded', lose: [], capabilities: ['card_payments', 'transfers'], ...options};
    const intents = new Map();
    const refunds = new Map();
    const keys = new Map();
    const events = [];
    const holds = [];
    let eventCount = 0;
    const copy = (value) => JSON.parse(JSON.stringify(value));
    const emit = (type, object) => events.push({id: `evt_${++eventCount}`, object: 'event', type, account: 'acct_a',
        data: {object: copy(object)}});

    const refundsOf = (intent) => [...refunds.values()].filter((refund) => refund.payment_intent === intent.id);
    const givenBack = (intent) => refundsOf(intent).filter(({status}) => !['failed', 'canceled'].includes(status))
        .reduce((total, {amount}) => total + amount, 0);
    const chargeOf = (intent) => ({id: `ch_${intent.id}`, object: 'charge', payment_intent: intent.id, paid: true, status: 'succeeded',
        amount: intent.amount, currency: intent.currency, amount_refunded: givenBack(intent),
        refunded: givenBack(intent) >= intent.amount, receipt_url: 'https://stripe.invalid/r'});

    function find(id) {
        const intent = intents.get(id);
        if (!intent) throw invalid(`No such payment_intent: ${id}`, 'resource_missing');
        return intent;
    }
    function requireTypes(types) {
        for (const type of types) {
            if (!behaviour.capabilities.includes(CAPABILITIES[type])) {
                throw invalid(`The payment method type "${type}" is invalid`, 'payment_intent_invalid_parameter');
            }
        }
    }
    function charge(intent) {
        intent.status = 'succeeded';
        intent.latest_charge = `ch_${intent.id}`;
        emit('charge.succeeded', chargeOf(intent));
    }
    function decline(intent) {
        intent.status = 'requires_payment_method';
        intent.payment_method = null;
        emit('payment_intent.payment_failed', intent);
    }
    function refund({payment_intent, amount}, status = behaviour.refund) {
        const intent = find(payment_intent);
        if (intent.status !== 'succeeded') throw invalid('This PaymentIntent does not have a successful charge to refund');
        const left = intent.amount - givenBack(intent);
        if (left === 0) throw invalid('Charge has already been refunded.', 'charge_already_refunded');
        if (amount > left) throw invalid('Refund amount is greater than unrefunded amount on charge');
        if (status === 'refused') throw invalid('This charge can not be refunded');
        const made = {id: `re_${refunds.size + 1}`, object: 'refund', payment_intent, charge: `ch_${intent.id}`, amount: amount ?? left, status};
        refunds.set(made.id, made);
        emit('refund.created', made);
        if (status === 'failed') emit('refund.failed', made);
        else emit('charge.refunded', chargeOf(intent));
        return made;
    }

    // Answers a request. The outcome is decided, and saved for its key, before the response is
    // held back or lost on the way.
    async function answer(name, params, account, run) {
        const held = holds.find((hold) => hold.name === name && !hold.used);
        if (held) held.used = true;
        const key = account?.idempotencyKey && `${account.stripeAccount}:${account.idempotencyKey}`;
        let saved = key && keys.get(key);
        if (saved) {
            if (saved.request !== JSON.stringify([name, params])) {
                throw stripeError('StripeIdempotencyError', 400, 'Keys for idempotent requests can only be used with the same parameters');
            }
            if (saved.isRunning) throw stripeError('StripeAPIError', 409, 'There is currently another in-progress request', 'idempotency_key_in_use');
        } else {
            saved = {request: JSON.stringify([name, params]), isRunning: true};
            if (key) keys.set(key, saved);
            if (held?.before) await held.wait();
            try {
                saved.result = copy(run());
            } catch (err) {
                saved.error = err;
            }
            if (held && !held.before) await held.wait();
            saved.isRunning = false;
        }
        if (behaviour.lose.includes(name)) throw stripeError('StripeConnectionError', undefined, 'socket hang up');
        if (saved.error) throw saved.error;
        return copy(saved.result);
    }

    h.on('stripe.paymentMethods.retrieve', async () => ({id: 'pm_a', customer: 'cus_a', card: {last4: '4242'}}));
    h.on('stripe.setupIntents.create', async (params, account) => answer('setupIntents.create', params, account, () => {
        requireTypes(params.payment_method_types);
        return {id: 'seti_1', client_secret: 'seti_1_secret_mock', status: 'requires_payment_method'};
    }));
    h.on('stripe.paymentIntents.create', async (params, account) => answer('paymentIntents.create', params, account, () => {
        requireTypes(params.payment_method_types);
        const id = `pi_${intents.size + 1}`;
        intents.set(id, {...params, id, object: 'payment_intent', client_secret: `${id}_secret_mock`,
            confirmation_method: 'automatic', status: 'requires_confirmation'});
        return intents.get(id);
    }));
    h.on('stripe.paymentIntents.retrieve', async (id, account) => answer('paymentIntents.retrieve', {id}, account, () => find(id)));
    h.on('stripe.paymentIntents.confirm', async (id, {payment_method}, account) =>
        answer('paymentIntents.confirm', {id}, account, () => {
            const intent = find(id);
            if (!['requires_confirmation', 'requires_payment_method'].includes(intent.status)) {
                throw invalid(`You cannot confirm this PaymentIntent because it has a status of ${intent.status}`, 'payment_intent_unexpected_state');
            }
            intent.payment_method = payment_method;
            if (behaviour.card === 'declined') {
                decline(intent);
                throw stripeError('StripeCardError', 402, 'Your card was declined.', 'card_declined');
            }
            if (behaviour.card === 'succeeds') charge(intent);
            else intent.status = behaviour.card === 'asks' ? 'requires_action' : 'processing';
            return intent;
        }));
    h.on('stripe.paymentIntents.cancel', async (id, account) => answer('paymentIntents.cancel', {id}, account, () => {
        const intent = find(id);
        if (!CANCELLABLE.includes(intent.status)) {
            throw invalid(`You cannot cancel this PaymentIntent because it has a status of ${intent.status}`, 'payment_intent_unexpected_state');
        }
        intent.status = 'canceled';
        return intent;
    }));
    h.on('stripe.refunds.create', async (params, account) => answer('refunds.create', params, account, () => refund(params)));
    h.on('stripe.refunds.list', async ({payment_intent}, account) =>
        answer('refunds.list', {payment_intent}, account, () => ({data: refundsOf(find(payment_intent)).reverse(), has_more: false})));

    return {
        behaviour, intents, refunds, events,
        // The bank's answer to 3-D Secure, or to a payment that is processing.
        approve: (id) => charge(find(id)),
        reject: (id) => decline(find(id)),
        // Somebody refunds in the Stripe dashboard.
        refundInDashboard: (id, amount, status = 'succeeded') => refund({payment_intent: id, amount}, status),
        // The bank, or Stripe, decides about a refund later.
        moveRefund(id, status) {
            const moved = Object.assign(refunds.get(id), {status});
            emit(status === 'failed' ? 'refund.failed' : 'refund.updated', moved);
        },
        // Holds the next request of this name until release(): `before` Stripe acts on it, or
        // only its response. `reached` resolves when it is there.
        hold(name, {before = false} = {}) {
            const hold = {name, before};
            const released = new Promise((resolve) => { hold.release = resolve; });
            hold.reached = new Promise((resolve) => {
                hold.wait = () => {
                    resolve();
                    return released;
                };
            });
            holds.push(hold);
            return hold;
        },
    };
};
