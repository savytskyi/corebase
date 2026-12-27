'use strict';
// Closing one's own account cancels what is still to come, gives the money back, and only then
// removes the account.
const test = require('node:test');
const assert = require('node:assert');
const {h, day, at, plus, book, patch, available, itemAttributes, addSchedule, paymentWorld, whileLocked} = require('./payment_world');

let w;
test.before(h.start);
test.after(h.stop);
test.beforeEach(async () => { w = await paymentWorld(); });

const close = (user = w.customer, body = {}) => h.api('DELETE', `/users/${user.id}`, {token: user.token, body});
const account = (user = w.customer) => h.knex('users').where({id: user.id}).first();
const isCancelled = async (id) => Boolean((await w.row(id)).cancelled_at);
const isFree = async (time) => (await available(w, day())).some(([from, to]) => from <= at(day(), time) && to >= plus(at(day(), time), 60));
const upcoming = (user = w.customer) => h.knex('bookings').where({customer_id: user.id}).whereNull('cancelled_at')
    .where('start_at', '>', new Date());

test('what is to come is cancelled and refunded, at every business, and what was stays', async () => {
    const cash = await w.book('09:00', {type: 'cash'});
    const unpaid = await w.book('10:00');
    const paid = await w.book('11:00');
    const intent = await w.pay(paid.id);
    const begun = await w.book('12:00');
    await w.pay(begun.id);
    await w.deliver();
    await w.begin(begun.id);
    const {other} = w;
    await h.knex('user_businesses').insert({user_id: w.customer.id, business_id: other.business.id, is_customer: true});
    const elsewhere = await h.insert('bookings', {business_id: other.business.id, venue_id: other.venue.id, customer_id: w.customer.id,
        start_at: at(day(), '09:00'), end_at: at(day(), '10:00'), amount_in_cents: 5000, payment_method_type: 'cash'});
    const mails = h.called('mail.send').length;

    const res = await close();
    assert.strictEqual(res.status, 204, res.text);
    for (const {id} of [cash, unpaid, paid, elsewhere]) {
        assert.ok(await isCancelled(id));
        assert.strictEqual((await w.row(id)).cancelled_by_user_id, w.customer.id);
        assert.ok((await w.items(id)).every((item) => item.cancelled_at));
    }
    assert.ok(!(await isCancelled(begun.id)));
    assert.strictEqual(await w.state(begun.id), 'paid');
    assert.strictEqual(await w.state(paid.id), 'refunded');
    assert.deepStrictEqual([...w.stripe.refunds.values()].map((refund) => [refund.payment_intent, refund.amount]), [[intent, 5000]]);
    for (const time of ['09:00', '10:00', '11:00']) assert.ok(await isFree(time), time);
    assert.strictEqual(h.called('mail.send').length, mails + 3, 'the employee hears of each');

    const {deleted_at, email} = await account();
    assert.ok(deleted_at);
    assert.strictEqual(email, `deleted_${w.customer.email}`);
    assert.strictEqual((await h.api('GET', '/users/me', {token: w.customer.token})).status, 401);
});

test('an account stays while a refund does not work, and can be closed once it does', async () => {
    const first = await w.book('09:00', {type: 'cash'});
    const second = await w.book('10:00');
    await w.pay(second.id);
    w.stripe.behaviour.refund = 'refused';
    const res = await close();
    assert.strictEqual(res.status, 400);
    assert.match(res.text, /could not be refunded/);
    assert.strictEqual((await account()).deleted_at, null);
    assert.ok(await isCancelled(first.id));
    assert.ok(!(await isCancelled(second.id)));
    assert.strictEqual(await w.state(second.id), 'processing');

    w.stripe.behaviour.refund = 'succeeded';
    assert.strictEqual((await close()).status, 204);
    assert.ok(await isCancelled(second.id));
    assert.strictEqual(w.stripe.refunds.size, 1);
});

test('a payment that is still being processed keeps the account until it is decided', async () => {
    w.stripe.behaviour.card = 'processing';
    const {id} = await w.book();
    const intent = await w.pay(id);
    assert.strictEqual((await close()).status, 409);
    assert.strictEqual((await account()).deleted_at, null);
    w.stripe.approve(intent);
    assert.strictEqual((await close()).status, 204);
    assert.strictEqual(await w.state(id), 'refunded');
});

test('nothing is cancelled for somebody who may not close the account', async () => {
    const {id} = await w.book('10:00', {type: 'cash'});
    await h.signedInLongAgo(w.customer);
    assert.strictEqual((await close()).status, 403);
    assert.strictEqual((await close(w.customer, {current_password: 'wrong'})).status, 403);
    assert.strictEqual((await h.api('DELETE', `/users/${w.customer.id}`, {token: w.other.customer.token})).status, 400);
    assert.ok(!(await isCancelled(id)));
    assert.strictEqual((await close(w.customer, {current_password: h.PASSWORD})).status, 204);
    assert.ok(await isCancelled(id));
});

test('an owner can not close the account, and keeps the bookings', async () => {
    const {id} = await w.book('10:00', {type: 'cash', actor: w.owner});
    assert.strictEqual((await close(w.owner)).status, 409);
    assert.ok(!(await isCancelled(id)));
});

test('the appointments of an employee who leaves stay for a colleague to take', async () => {
    const {id} = await w.book('10:00', {type: 'cash'});
    await addSchedule(w, w.manager, w.venue, ['09:00', '17:00']);
    assert.strictEqual((await close(w.employee)).status, 204);
    assert.ok(!(await isCancelled(id)));
    const [item] = await w.items(id);
    const res = await patch(w.manager, `/booking-items/${item.id}`, {employee_id: w.manager.id});
    assert.strictEqual(res.status, 200, res.text);
});

test('nobody books for an account that was closed, or moves what it had into the future', async () => {
    const past = await w.book('10:00', {type: 'cash'});
    const others = await w.book('11:00', {type: 'cash', actor: w.manager});
    await w.begin(past.id);
    // An invitation still names the account.
    await h.insert('invites', {business_id: w.business.id, user_id: w.customer.id, is_customer: true, invite_code: 'x'});
    assert.strictEqual((await close()).status, 204);

    const attributes = {customer_id: w.customer.id};
    assert.strictEqual((await book(w, at(day(), '14:00'), {actor: w.manager, attributes})).status, 409);
    assert.strictEqual((await w.change(others.id, attributes)).status, 409);
    assert.strictEqual((await w.change(past.id, {start_at: at(day(), '14:00')})).status, 409);
    const [item] = await w.items(past.id);
    assert.strictEqual((await patch(w.manager, `/booking-items/${item.id}`, itemAttributes(w, at(day(), '14:00')))).status, 409);
    assert.deepStrictEqual(await upcoming(), []);
    // What was can still be corrected.
    assert.strictEqual((await w.change(past.id, {comments: 'Left early'})).status, 200);
});

// ---- At the same moment ----

test('a booking that is saved while the account closes is cancelled, too', async () => {
    const start = at(day(), '10:00');
    const res = await whileLocked('users', w.customer.id, async (trx) => {
        const times = {start_at: start, end_at: plus(start, 60), business_id: w.business.id, venue_id: w.venue.id};
        const [{id}] = await trx('bookings').insert({...times, customer_id: w.customer.id, payment_method_type: 'cash', amount_in_cents: 5000}).returning('id');
        await trx('booking_items').insert({...times, booking_id: id, service_id: w.service.id, employee_id: w.employee.id, duration_in_minutes: 60});
    }, close);
    assert.strictEqual(res.status, 204, res.text);
    assert.deepStrictEqual(await upcoming(), []);
    assert.ok(await isFree('10:00'));
});

test('a booking that waits for the closing account is refused', async () => {
    const res = await whileLocked('users', w.customer.id,
        (trx) => trx('users').where({id: w.customer.id}).update({deleted_at: new Date()}),
        () => book(w, at(day(), '10:00'), {actor: w.manager, attributes: {customer_id: w.customer.id}}));
    assert.strictEqual(res.status, 409, res.text);
    assert.ok(await isFree('10:00'));
});

test('a card charged while the account closes is refunded', async () => {
    const {id} = await w.book();
    const intent = await w.intentFor(id);
    const held = w.stripe.hold('paymentIntents.confirm');
    const paying = w.confirm(id, intent);
    await held.reached;
    assert.strictEqual((await close()).status, 204);
    held.release();
    assert.strictEqual((await paying).status, 409);
    await w.deliver();
    assert.strictEqual(await w.state(id), 'refunded');
    assert.strictEqual(w.stripe.refunds.size, 1);
});

test('closing, booking, paying, moving and cancelling at once: no account without its bookings settled', async () => {
    for (let round = 0; round < 12; round++) {
        w = await paymentWorld();
        const {customer, manager} = w;
        const first = await w.book('10:00');
        const second = await w.book('12:00', {type: 'cash'});
        const begun = await w.book('13:00', {type: 'cash'});
        await w.begin(begun.id);
        const intent = await w.intentFor(first.id);
        const attributes = {customer_id: customer.id};
        const work = [
            () => close(),
            () => w.confirm(first.id, intent),
            () => w.change(first.id, {start_at: at(day(), '14:00')}),
            () => w.change(begun.id, {start_at: at(day(), '16:00')}),
            () => book(w, at(day(8), '09:00'), {actor: manager, attributes}),
            () => w.cancel(second.id),
            () => close(),
        ];
        const shift = round % work.length;
        const results = await Promise.all([...work.slice(shift), ...work.slice(0, shift)].map((run) => run()));
        assert.ok(results.every(({status}) => status < 500), results.map(({status, text}) => `${status} ${text}`).join('\n'));
        await w.deliver();

        // A request that lost against another one may have to be repeated.
        if (!(await account()).deleted_at) assert.strictEqual((await close()).status, 204);
        await w.deliver();
        assert.deepStrictEqual(await upcoming(customer), []);
        const isCharged = w.stripe.intents.get(intent).status === 'succeeded';
        assert.strictEqual(w.stripe.refunds.size, isCharged ? 1 : 0);
        assert.strictEqual(await w.state(first.id), isCharged ? 'refunded' : 'not_charged');
        assert.strictEqual((await account(customer)).email, `deleted_${customer.email}`);
        const {rows} = await h.knex.raw(`select i.id from booking_items i join bookings b on b.id = i.booking_id
            where (i.cancelled_at is null) <> (b.cancelled_at is null)`);
        assert.deepStrictEqual(rows, []);
    }
});
