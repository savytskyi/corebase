const Router = require('koa-router');
const {enabledFeatures} = require('../../utils/features');

const router = new Router({prefix: '/features'});

// Public: sign-in pages need to know, too. Says what works, not how it is configured.
router.get('/', async (ctx) => {
    ctx.body = {data: enabledFeatures()};
});

module.exports = router;
