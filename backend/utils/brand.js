// Instance branding. Business branding (name, colours, images) lives in the database.
const {getEmberAddress} = require('./host_address');

function brandName() {
    return process.env.BRAND_NAME || 'Corebase';
}

module.exports = {brandName, appUrl: getEmberAddress};
