const Router = require('koa-router');

// API_PREFIX (such as /api/v1) is empty where a proxy in front of the server removes it.
const apiPrefix = process.env.API_PREFIX?.trim().replace(/^\/+|\/+$/g, '');
const router = new Router({prefix: apiPrefix ? `/${apiPrefix}` : ''});

const resources = [
    require('./apple'),
    require('./booking_items'),
    require('./bookings'),
    require('./businesses'),
    require('./device_tokens'),
    require('./employee_schedules'),
    require('./faqs'),
    require('./features'),
    require('./images'),
    require('./legal_documents'),
    require('./message_rooms'),
    require('./messages'),
    require('./notifications'),
    require('./payment_methods'),
    require('./payout_methods'),
    require('./reviews'),
    require('./security_check'),
    require('./services'),
    require('./stripe'),
    require('./transactions'),
    require('./users'),
    require('./venues'),
];
for (const resource of resources) router.use(resource.routes(), resource.allowedMethods());

router.get('/', async (ctx) => {
    ctx.body = {data: 'OK'};
});

module.exports = router;
