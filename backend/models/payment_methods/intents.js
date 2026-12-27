// Ending a payment intent at Stripe.
const stripe = require('../../utils/stripe');

// Cancels the intent, unless it is already in one of the `keep` statuses. Returns the status in
// which it ended. A payment may succeed at this very moment: then Stripe refuses to cancel it,
// and says what became of it.
async function stopIntent(intentId, account, keep = ['succeeded']) {
    const final = ['canceled', ...keep];
    const {status} = await stripe.paymentIntents.retrieve(intentId, account);
    if (final.includes(status)) return status;
    try {
        await stripe.paymentIntents.cancel(intentId, account);
        return 'canceled';
    } catch (err) {
        const current = await stripe.paymentIntents.retrieve(intentId, account);
        if ([...final, 'processing'].includes(current.status)) return current.status;
        throw err;
    }
}

module.exports = {stopIntent};
