// Existing payment operations can use the key even when new card work is unavailable.
module.exports = require('stripe')(process.env.STRIPE_SECRET?.trim() || 'sk_not_configured');
