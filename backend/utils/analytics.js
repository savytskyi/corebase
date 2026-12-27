// Optional: events (with user name, email and phone) are sent only if the operator sets a token.
const Mixpanel = require('mixpanel');

const mixpanel = process.env.MIXPANEL_TOKEN
    ? Mixpanel.init(process.env.MIXPANEL_TOKEN, {host: process.env.MIXPANEL_HOST || 'api-eu.mixpanel.com'})
    : null;

function track(event, user) {
    if (!mixpanel) return;
    if (user) {
        mixpanel.people.set(user.id, {
            $first_name: user.full_name,
            $email: user.email,
            $phone: user.phone_number,
        });
    }
    mixpanel.track(event, {distinct_id: user?.id ?? null});
}

module.exports = {track};
