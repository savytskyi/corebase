const Router = require('koa-router');
const {attributesOf, found} = require('../../utils/http');
const {z, validate, id, optionalId, integer, string, instant, day, paymentType} = require('../../utils/validation');
const {pageFields} = require('../../utils/pagination');
const {UnauthorizedError} = require('../../utils/errors');
const itemSchema = require('../booking_items/schema');
const BookingModel = require('../../models/bookings');
const {authRouteMiddleware, openRouteMiddleware} = require('../../controllers/users/auth');
const {objectToEmber, arrayToEmber} = require('../../models/ember');
const {track} = require('../../utils/analytics');

const router = new Router({prefix: '/bookings'});
const TYPE = 'booking';

// What a client may ever choose. The model narrows this by role; price, ownership and
// payment state are the server's.
const details = {
    customer_id: optionalId,
    color_code: string().nullish(),
    state: integer(0, 5).nullish(),
    comments: string().nullish(),
    amount_in_cents: integer().nullish(),
};
const createSchema = z.object({
    ...details,
    business_id: id,
    venue_id: id,
    payment_method_type: z.enum(['cash', 'card']),
    payment_method_id: optionalId,
    stripe_payment_method_id: string().nullish(),
});
const itemsSchema = z.object({
    booking_items: z.array(z.object({data: z.object({attributes: itemSchema})})).min(1),
});
// Clients send every attribute; null leaves a required value as it is.
// With booking_items these become the services of the booking, and their times its times.
const itemChangesSchema = z.object({
    booking_items: z.array(z.object({data: z.object({id: optionalId, attributes: itemSchema})})).min(1).nullish(),
});
const updateSchema = z.object({...details, venue_id: optionalId, payment_method_type: paymentType.nullish(),
    start_at: instant.nullish(), end_at: instant.nullish()});
const listSchema = z.object({
    business_id: id, venue_id: id.optional(), customer_id: id.optional(), employee_id: id.optional(), service_id: id.optional(),
    payment: z.enum(BookingModel.LIST_PAYMENTS).optional(),
    date: day.optional(), start_from: instant.optional(), end_from: instant.optional(), end_to: instant.optional(),
    reviewable: z.enum(['true']).optional(),
    // The latest first, unless asked otherwise: the first page then has everything still to come.
    sort: z.enum(BookingModel.LIST_SORTS).default('date'), order: z.enum(['asc', 'desc']).default('desc'),
    ...pageFields,
});
const availableSchema = z.object({business_id: id, venue_id: id.optional(), employee_id: id.optional(),
    start_date: string().optional(), end_date: string().optional(), except_booking_id: id.optional()});

router.get('/', authRouteMiddleware, async (ctx) => {
    const bookings = await BookingModel.getAll(ctx.state.user, validate(listSchema, ctx.query));
    track('GET /bookings', ctx.state.user);
    ctx.body = bookings;
});

router.get('/get/available', openRouteMiddleware, async (ctx) => {
    // Anonymous visitors must say which venue they are booking at.
    if (!ctx.state.user && (!ctx.query.business_id || !ctx.query.venue_id)) throw new UnauthorizedError();
    const {business_id, venue_id, employee_id, start_date, end_date, except_booking_id} = validate(availableSchema, ctx.query);
    const days = await BookingModel.getAvailable(ctx.state.user, business_id, venue_id, employee_id, start_date, end_date,
        except_booking_id);
    track('GET /bookings/available', ctx.state.user);
    ctx.body = {status: 'success', data: days};
});

router.get('/:id', authRouteMiddleware, async (ctx) => {
    const booking = found(await BookingModel.getById(ctx.params.id, ctx.state.user));
    track('GET /bookings/:id', ctx.state.user);
    ctx.body = booking;
});

router.post('/', authRouteMiddleware, async (ctx) => {
    const attributes = attributesOf(ctx, createSchema);
    const items = validate(itemsSchema, ctx.request.body.data).booking_items.map((item) => item.data.attributes);
    const {booking, bookingItems} = await BookingModel.create(attributes, items, ctx.state.user);
    track('POST /bookings', ctx.state.user);
    ctx.status = 201;
    ctx.body = {status: 'success', data: objectToEmber(booking, TYPE), included: arrayToEmber(bookingItems, 'booking_item')};
});

async function update(ctx) {
    const attributes = attributesOf(ctx, updateSchema);
    const items = validate(itemChangesSchema, ctx.request.body.data).booking_items
        ?.map(({data}) => ({...data.attributes, id: data.id ?? undefined}));
    const {booking, bookingItems} = await BookingModel.updateById(ctx.params.id, attributes, items, ctx.state.user);
    track('PUT /bookings', ctx.state.user);
    ctx.body = {status: 'success', data: objectToEmber(booking, TYPE), included: arrayToEmber(bookingItems, 'booking_item')};
}

router.put('/:id', authRouteMiddleware, update);
router.patch('/:id', authRouteMiddleware, update);

router.delete('/:id', authRouteMiddleware, async (ctx) => {
    await BookingModel.deleteById(ctx.params.id, ctx.state.user);
    track('DELETE /bookings', ctx.state.user);
    ctx.status = 204;
});

module.exports = router;
