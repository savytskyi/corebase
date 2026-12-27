// How long a booking keeps its time while it waits to be paid online (PAYMENT_HOLD_MINUTES).
const DEFAULT_MINUTES = 30;
const MAX_MINUTES = 30 * 24 * 60;

// The number of minutes; 0 if bookings wait forever; null if the setting makes no sense.
function holdMinutes(value = process.env.PAYMENT_HOLD_MINUTES) {
    const text = value?.trim();
    if (!text) return DEFAULT_MINUTES;
    return /^\d+$/.test(text) && Number(text) <= MAX_MINUTES ? Number(text) : null;
}

module.exports = {holdMinutes, MAX_MINUTES};
