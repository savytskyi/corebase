const Router = require('koa-router');
const {attributesOf, found} = require('../../utils/http');
const {z, validate, id, optionalId, weekHours} = require('../../utils/validation');
const {authRouteMiddleware} = require('../../controllers/users/auth');
const EmployeeScheduleModel = require('../../models/employee_schedules');
const {objectToEmber, arrayToEmber} = require('../../models/ember');
const {track} = require('../../utils/analytics');

const router = new Router({prefix: '/employee-schedules'});
const TYPE = 'employee_schedule';

const createSchema = z.object({business_id: id, venue_id: id, employee_id: id, service_id: optionalId, ...weekHours});
const updateSchema = createSchema.omit({business_id: true}).partial();
const listSchema = z.object({employee_id: id.optional(), business_id: id.optional()});

router.get('/', authRouteMiddleware, async (ctx) => {
    const {employee_id, business_id} = validate(listSchema, ctx.query);
    const schedules = await EmployeeScheduleModel.getAll(ctx.state.user, employee_id, business_id);
    track('GET /employee-schedules', ctx.state.user);
    ctx.body = {status: 'success', data: arrayToEmber(schedules, TYPE)};
});

router.get('/:id', authRouteMiddleware, async (ctx) => {
    const schedule = await EmployeeScheduleModel.getById(ctx.params.id, ctx.state.user);
    track('GET /employee-schedules/:id', ctx.state.user);
    ctx.body = {status: 'success', data: objectToEmber(schedule, TYPE)};
});

router.post('/', authRouteMiddleware, async (ctx) => {
    const schedule = await EmployeeScheduleModel.create(attributesOf(ctx, createSchema), ctx.state.user);
    track('POST /employee-schedules', ctx.state.user);
    ctx.status = 201;
    ctx.body = {status: 'success', data: objectToEmber(schedule, TYPE)};
});

async function update(ctx) {
    const schedule = found(await EmployeeScheduleModel.updateById(ctx.params.id, attributesOf(ctx, updateSchema), ctx.state.user));
    track('PUT /employee-schedules', ctx.state.user);
    ctx.body = {status: 'success', data: objectToEmber(schedule, TYPE)};
}

router.put('/:id', authRouteMiddleware, update);
router.patch('/:id', authRouteMiddleware, update);

router.delete('/:id', authRouteMiddleware, async (ctx) => {
    await EmployeeScheduleModel.deleteById(ctx.params.id, ctx.state.user);
    track('DELETE /employee-schedules', ctx.state.user);
    ctx.status = 204;
});

module.exports = router;
