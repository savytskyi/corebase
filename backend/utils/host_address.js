// The public address of the web app, used in emailed links and the booking widget. Behind one
// reverse proxy PUBLIC_URL is enough; FULL_DOMAIN_FRONTEND is for a web app on a host of its own.
function getEmberAddress() {
    if (process.env.PUBLIC_URL) return process.env.PUBLIC_URL.replace(/\/+$/, '');
    const scheme = process.env.NODE_ENV === 'production' ? 'https://' : 'http://';
    return scheme + process.env.FULL_DOMAIN_FRONTEND;
}

module.exports = {getEmberAddress};
