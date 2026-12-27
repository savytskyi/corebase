'use strict';
// Bookings that wait to be paid online keep their time for so long, and no longer.
const test = require('node:test');
const assert = require('node:assert');
const {spawn} = require('child_process');
const path = require('path');
const {h, day, at, plus, book, patch, available, overlaps, paymentWorld, whileLocked} = require('./payment_world');
const {expireUnpaid} = require('../../models/bookings/expiry');

let w;
test.before(h.start);
test.after(h.stop);
test.beforeEach(async () => { w = await paymentWorld(); });
test.afterEach(() => { delete process.env.PAYMENT_HOLD_MINUTES; });

const minutesLeft = ({payment_due_at}) => Math.round((new Date(payment_due_at) - Date.now()) / 60000);
const isFree = async (time) => (await available(w, day())).some(([from, to]) => from <= at(day(), time) && to >= plus(at(day(), time), 60));

// A booking and its items are either both cancelled, by nobody in particular, or both not.
async function assertExpired(id, expected = true) {
    const [booking, items] = [await w.row(id), await w.items(id)];
    assert.strictEqual(Boolean(booking.cancelled_at), expected);
    if (expected) assert.strictEqual(booking.cancelled_by_user_id, null);
    assert.ok(items.every((item) => Boolean(item.cancelled_at) === expected));
}

// ---- Which bookings have to be paid in time ----

test('only what is to be paid online has a time to pay', async () => {
    assert.strictEqual(minutesLeft(await w.book('09:00')), 30);
    assert.strictEqual((await w.book('10:00', {type: 'cash'})).payment_due_at, null);
    assert.strictEqual((await w.book('11:00', {type: 'cash', actor: w.employee})).payment_due_at, null);
    await h.knex('services').update({price_in_cents: 0});
    assert.strictEqual((await w.book('12:00')).payment_due_at, null);
});

test('the time is configurable, and 0 lets bookings wait forever', async () => {
    process.env.PAYMENT_HOLD_MINUTES = '120';
    assert.strictEqual(minutesLeft(await w.book('09:00')), 120);
    process.env.PAYMENT_HOLD_MINUTES = '0';
    assert.strictEqual((await w.book('10:00')).payment_due_at, null);
});

test('clients can not choose the time themselves', async () => {
    const res = await book(w, at(day(), '09:00'), {attributes: {payment_method_type: 'card', payment_due_at: '2099-01-01T00:00:00Z'}});
    assert.strictEqual(minutesLeft(res.body.data.attributes), 30);
    const {id} = res.body.data.attributes;
    await w.change(id, {payment_due_at: '2099-01-01T00:00:00Z'}, w.owner);
    assert.strictEqual(minutesLeft(await w.row(id)), 30);
});

// ---- Expiring ----

test('an unpaid booking gives its time back, and somebody else can have it', async () => {
    const {id} = await w.book('10:00');
    await expireUnpaid();
    await assertExpired(id, false);
    assert.ok(!(await isFree('10:00')));

    await w.late(id);
    const mails = h.called('mail.send').length;
    await expireUnpaid();
    await assertExpired(id);
    assert.ok(await isFree('10:00'));
    assert.strictEqual(await w.state(id), 'not_charged');
    const [{args: [mail]}] = h.called('mail.send').slice(mails);
    assert.strictEqual(mail.to, w.employee.email);
    await w.book('10:00');

    // Once, and nothing brings it back.
    await expireUnpaid();
    assert.strictEqual(h.called('mail.send').length, mails + 2);
    assert.strictEqual((await w.change(id, {payment_method_type: 'cash'}, w.customer)).status, 409);
    assert.strictEqual((await w.post(`/payment-methods/${w.paymentMethod.id}/stripe-create-payment-intent`,
        {payment_method_id: 'pm_a', business_id: w.business.id, booking_id: id, amount_in_cents: 5000})).status, 409);
});

test('cash, paid, refunded and begun bookings never expire', async () => {
    const ids = {};
    for (const [i, name] of ['cash', 'agreed', 'recorded', 'charged', 'reported', 'refunded', 'begun', 'old'].entries()) {
        ids[name] = (await w.book('10:00', {type: name === 'cash' ? 'cash' : 'card', days: 7 + i})).id;
    }
    assert.strictEqual((await w.change(ids.agreed, {payment_method_type: 'cash'}, w.customer)).status, 200);
    const recorded = await w.post('/transactions', {data: {attributes: {business_id: w.business.id, booking_id: ids.recorded,
        payment_method_type: 'cash', amount_in_cents: 5000}}}, w.manager);
    assert.strictEqual(recorded.status, 201, recorded.text);
    await w.pay(ids.reported);
    const refunded = await w.pay(ids.refunded);
    w.stripe.refundInDashboard(refunded);
    await w.deliver();
    await w.pay(ids.charged);
    await w.late(...Object.values(ids));
    await w.begin(ids.begun);
    await h.knex('bookings').where({id: ids.old}).update({payment_due_at: null}); // from before the upgrade
    await expireUnpaid();
    for (const id of Object.values(ids)) await assertExpired(id, false);
    assert.strictEqual(await w.state(ids.refunded), 'refunded');
});

test('a payment that was never finished is stopped first, so that it can not be approved later', async () => {
    w.stripe.behaviour.card = 'asks';
    const {id} = await w.book();
    const intent = await w.pay(id);
    await w.late(id);
    await expireUnpaid();
    await assertExpired(id);
    assert.strictEqual(w.stripe.intents.get(intent).status, 'canceled');
    assert.strictEqual(await w.state(id), 'not_charged');
});

test('a payment that went through without Stripe telling us keeps the booking', async () => {
    w.stripe.behaviour.card = 'asks';
    const {id} = await w.book();
    const intent = await w.pay(id);
    w.stripe.approve(intent);
    await w.late(id);
    await expireUnpaid();
    await assertExpired(id, false);
    assert.strictEqual(await w.state(id), 'processing');
    await w.deliver();
    assert.strictEqual(await w.state(id), 'paid');
});

test('a booking whose payment can not be checked waits, and holds no other one up', async () => {
    w.stripe.behaviour.card = 'asks';
    const first = await w.book('09:00');
    await w.pay(first.id);
    const second = await w.book('10:00');
    await w.late(first.id, second.id);
    w.stripe.behaviour.lose = ['paymentIntents.retrieve'];
    await expireUnpaid();
    await assertExpired(first.id, false);
    await assertExpired(second.id);
    w.stripe.behaviour.lose = [];
    await expireUnpaid();
    await assertExpired(first.id);
});

test('the server looks for them by itself', async () => {
    const {id} = await w.book();
    await w.late(id);
    const server = spawn(process.execPath, ['app.js'], {cwd: path.resolve(__dirname, '../..'), env: {...process.env, PORT: '0'}});
    let output = '';
    for (const stream of [server.stdout, server.stderr]) stream.on('data', (chunk) => { output += chunk; });
    try {
        for (let i = 0; i < 200 && !(await w.row(id)).cancelled_at; i++) await new Promise((resolve) => { setTimeout(resolve, 100); });
        assert.ok((await w.row(id)).cancelled_at, output);
    } finally {
        server.kill();
    }
});

// ---- Changes ----

test('when staff change the time or the price there is the full time to pay again', async () => {
    const {id} = await w.book('10:00');
    const [item] = await w.items(id);
    const changes = [
        () => w.change(id, {start_at: at(day(), '11:00')}),
        () => w.change(id, {amount_in_cents: 4000}),
        () => patch(w.manager, `/booking-items/${item.id}`, {service_id: w.short.id}),
        () => patch(w.employee, `/booking-items/${item.id}`, {start_at: at(day(), '13:00')}),
    ];
    for (const change of changes) {
        await w.late(id);
        const res = await change();
        assert.strictEqual(res.status, 200, res.text);
        assert.strictEqual(minutesLeft(await w.row(id)), 30);
    }
    await expireUnpaid();
    await assertExpired(id, false);
});

test('a customer can not get more time by changing the booking', async () => {
    const {id} = await w.book('10:00');
    await w.late(id);
    const res = await w.change(id, {comments: 'Wait for me', start_at: at(day(), '12:00'), amount_in_cents: 1}, w.customer);
    assert.strictEqual(res.status, 200, res.text);
    await expireUnpaid();
    await assertExpired(id);
});

test('between cash and card the time to pay ends and starts again', async () => {
    const {id} = await w.book('10:00');
    await w.change(id, {payment_method_type: 'cash'}, w.customer);
    assert.strictEqual((await w.row(id)).payment_due_at, null);
    await w.change(id, {payment_method_type: 'card'});
    assert.strictEqual(minutesLeft(await w.row(id)), 30);
});

test('a booking from before the upgrade stays without a limit when it is moved', async () => {
    const {id} = await w.book('10:00');
    await h.knex('bookings').where({id}).update({payment_due_at: null});
    assert.strictEqual((await w.change(id, {start_at: at(day(), '11:00')})).status, 200);
    assert.strictEqual((await w.row(id)).payment_due_at, null);
});

// ---- At the same moment ----

test('a card that is being charged when the time is over: the booking stays, paid', async () => {
    const {id} = await w.book();
    const intent = await w.intentFor(id);
    const held = w.stripe.hold('paymentIntents.confirm');
    const paying = w.confirm(id, intent);
    await held.reached;
    await w.late(id);
    await expireUnpaid();
    held.release();
    assert.strictEqual((await paying).status, 200);
    await assertExpired(id, false);
    await w.deliver();
    assert.strictEqual(await w.state(id), 'paid');
});

test('a card that is not charged yet when the time is over is not charged any more', async () => {
    const {id} = await w.book();
    const intent = await w.intentFor(id);
    const held = w.stripe.hold('paymentIntents.confirm', {before: true});
    const paying = w.confirm(id, intent);
    await held.reached;
    await w.late(id);
    await expireUnpaid();
    held.release();
    assert.ok((await paying).status >= 400);
    await assertExpired(id);
    assert.strictEqual(w.stripe.intents.get(intent).status, 'canceled');
});

test('a payment, a new time, cash or a cancellation that gets the lock first is respected', async () => {
    const claim = (trx, id) => trx('transactions').insert({business_id: w.business.id, user_id: w.customer.id, booking_id: id,
        active_booking_id: id, stripe_payment_intent_id: 'pi_other', stripe_status: 'confirming', payment_method_type: 'card'});
    const update = (changes) => (trx, id) => trx('bookings').where({id}).update(changes);
    const firsts = {
        payment: claim,
        time: update({payment_due_at: new Date(Date.now() + 60000)}),
        cash: update({payment_method_type: 'cash'}),
    };
    for (const [i, [name, first]] of Object.entries(firsts).entries()) {
        const {id} = await w.book('10:00', {days: 7 + i});
        await w.late(id);
        await whileLocked('bookings', id, (trx) => first(trx, id), expireUnpaid);
        assert.strictEqual((await w.row(id)).cancelled_at, null, name);
    }
    const {id} = await w.book('15:00');
    await w.late(id);
    await whileLocked('bookings', id, (trx) => update({cancelled_at: new Date(), cancelled_by_user_id: w.customer.id})(trx, id), expireUnpaid);
    assert.strictEqual((await w.row(id)).cancelled_by_user_id, w.customer.id);
});

test('paying, cancelling and expiring at once never leave a charge without a booking', async () => {
    for (let round = 0; round < 12; round++) {
        w = await paymentWorld();
        const {id} = await w.book();
        const intent = await w.intentFor(id);
        await w.late(id);
        const work = [() => w.confirm(id, intent), expireUnpaid, ...(round % 2 ? [() => w.cancel(id)] : []), expireUnpaid];
        const [paying] = await Promise.all((round % 3 ? work : [...work.slice(0, 1), ...work.slice(1).reverse()]).map((run) => run()));
        await w.deliver();
        const booking = await w.row(id);
        const isCharged = w.stripe.intents.get(intent).status === 'succeeded';
        assert.ok((await w.items(id)).every((item) => Boolean(item.cancelled_at) === Boolean(booking.cancelled_at)));
        if (booking.cancelled_at) {
            assert.strictEqual(w.stripe.refunds.size, isCharged ? 1 : 0);
            assert.strictEqual(await w.state(id), isCharged ? 'refunded' : 'not_charged');
        } else if (isCharged) {
            assert.strictEqual(paying.status, 200, paying.text);
            assert.strictEqual(await w.state(id), 'paid');
        }
        await expireUnpaid();
        assert.ok(isCharged || (await w.row(id)).cancelled_at, 'nothing unpaid is left');
    }
});

test('moving a booking while it expires: it is moved, or cancelled, and never both', async () => {
    for (let round = 0; round < 12; round++) {
        w = await paymentWorld();
        const {id} = await w.book('10:00');
        await w.late(id);
        const move = () => w.change(id, {start_at: at(day(), '14:00')});
        // Somebody else takes the time as soon as it is free.
        const [moved] = await Promise.all([move(), expireUnpaid(), book(w, at(day(), '10:00'))]);
        const booking = await w.row(id);
        const isMoved = moved.status === 200;
        assert.ok(isMoved || moved.status === 409, moved.text);
        assert.strictEqual(Boolean(booking.cancelled_at), !isMoved);
        assert.strictEqual(booking.start_at.toISOString(), at(day(), isMoved ? '14:00' : '10:00'));
        for (const item of await w.items(id)) {
            assert.strictEqual(Boolean(item.cancelled_at), !isMoved);
            assert.strictEqual(item.start_at.getTime(), booking.start_at.getTime());
        }
        assert.deepStrictEqual(await overlaps(), []);
    }
});

test('two runs at once cancel a booking, and tell about it, once', async () => {
    const {id} = await w.book();
    await w.late(id);
    const mails = h.called('mail.send').length;
    await Promise.all([expireUnpaid(), expireUnpaid(), expireUnpaid()]);
    await assertExpired(id);
    assert.strictEqual(h.called('mail.send').length, mails + 1);
});
