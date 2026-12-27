'use strict';
// Registration to refund through the public API, on an instance with no platform
// billing: no approval, no subscription, no commission.
const test = require('node:test');
const assert = require('node:assert');
const h = require('./harness');

test.before(async () => { await h.start(); });
test.beforeEach(async () => { await h.reset(); });
test.after(h.stop);

const DAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];
const call = async (method, url, token, body) => {
    const res = await h.api(method, url, {token, body});
    assert.ok(res.status < 300, `${method} ${url} -> ${res.status} ${res.text.slice(0, 600)}`);
    return res;
};
const data = (attributes, extra = {}) => ({data: {attributes, ...extra}});
const codeFor = async (email) => (await h.knex('users').where({email}).first()).one_time_email_password;

function slot(daysAhead, hour) {
    const start = new Date(Date.now() + daysAhead * 86400000);
    start.setUTCHours(hour, 0, 0, 0);
    return {start: start.toISOString(), end: new Date(start.getTime() + 3600000).toISOString()};
}

async function registerOwner() {
    const owner = {full_name: 'New Owner', email: 'owner@synthetic.test', phone_number: '+14155550101', password: h.PASSWORD};
    await call('POST', '/users/signup', null, data(owner));
    // The person signing up is the only one who is told.
    assert.deepStrictEqual(h.called('mail.send').map((c) => c.args[0].to), [owner.email]);
    const confirmed = await call('POST', '/users/email-confirmation', null,
        {email: owner.email, one_time_password: await codeFor(owner.email), password: owner.password});
    return confirmed.body.access_token;
}

async function setUpBusiness(ownerToken) {
    const created = await call('POST', '/businesses', ownerToken, data({
        display_name: 'Corner Barbers', industry: null, registration_type: 'company',
        company_legal_name: 'Corner Barbers LLC', country: 'US', city: 'Town', zip: '00000', address1: '1 Main St',
        currency_code: 'usd', is_cash_payments_available: true,
    }));
    const businessId = Number(created.body.data.id);
    const venue = await call('POST', '/venues', ownerToken, data({
        business_id: businessId, display_name: 'Main', address1: '1 Main St', city: 'Town', country: 'US', zip: '00000',
        timezone_name: 'UTC',
    }));
    const service = await call('POST', '/services', ownerToken, data({
        business_id: businessId, display_name: 'Cut', description: 'Haircut', price_in_cents: 3000, duration_in_minutes: 60,
    }));
    const venueId = Number(venue.body.data.id);
    const serviceId = Number(service.body.data.id);

    await call('POST', '/users', ownerToken, data({
        email: 'barber@synthetic.test', temp_business_id: businessId, is_employee: true,
    }));
    const invite = await h.knex('invites').where({business_id: businessId}).first();
    await call('POST', '/users/invite/signup', null, {
        business_id: businessId, invite_code: invite.invite_code, email: 'barber@synthetic.test',
        password: h.PASSWORD, full_name: 'Barber One', phone_number: '+14155550102',
    });
    const employee = await h.knex('users').where({email: 'barber@synthetic.test'}).first();

    const schedule = {business_id: businessId, venue_id: venueId, employee_id: employee.id};
    for (const day of DAYS) Object.assign(schedule, {[`${day}1_start`]: '09:00', [`${day}1_end`]: '17:00'});
    await call('POST', '/employee-schedules', ownerToken, data(schedule));
    return {businessId, venueId, serviceId, employeeId: employee.id};
}

async function customerLogin(businessId) {
    const email = 'client@synthetic.test';
    await call('POST', '/users/email-login', null, {email, business_id: businessId});
    const res = await call('POST', '/users/email-confirmation', null,
        {email, business_id: businessId, one_time_password: await codeFor(email)});
    return res.body.access_token;
}

function book(shop, token, when, paymentType, extra = {}) {
    return h.api('POST', '/bookings', {token, body: {data: {
        attributes: {
            business_id: shop.businessId, venue_id: shop.venueId, payment_method_type: paymentType,
            start_at: when.start, end_at: when.end, ...extra,
        },
        booking_items: [{data: {attributes: {
            service_id: shop.serviceId, employee_id: shop.employeeId, duration_in_minutes: 60,
            start_at: when.start, end_at: when.end,
        }}}],
    }}});
}

test('a new business takes and cancels a cash booking with no Stripe, approval or subscription', async () => {
    const owner = await registerOwner();
    const shop = await setUpBusiness(owner);
    const available = await call('GET', `/bookings/get/available?business_id=${shop.businessId}&venue_id=${shop.venueId}`);
    assert.ok(available.text.includes('availableTimes'), available.text.slice(0, 300));

    const customer = await customerLogin(shop.businessId);
    const res = await book(shop, customer, slot(3, 10), 'cash');
    assert.ok(res.status < 300, res.text);
    const booking = await h.knex('bookings').first();
    assert.deepStrictEqual([booking.amount_in_cents, booking.payment_method_type], [3000, 'cash']);
    // The same slot can not be taken twice.
    assert.ok((await book(shop, customer, slot(3, 10), 'cash')).status >= 400);

    await call('DELETE', `/bookings/${booking.id}`, customer);
    assert.ok((await h.knex('bookings').where({id: booking.id}).first()).cancelled_at);
    assert.deepStrictEqual(h.called('stripe.'), []);
});

test('card payment on the connected account carries no platform fee, and is refunded on cancel', async () => {
    const owner = await registerOwner();
    const shop = await setUpBusiness(owner);
    h.on('stripe.accounts.create', async () => ({id: 'acct_shop'}));
    h.on('stripe.accountLinks.create', async () => ({url: 'https://connect.test/onboarding'}));
    await call('POST', `/businesses/${shop.businessId}/stripe-account`, owner, {country_code: 'US'});

    const customer = await customerLogin(shop.businessId);
    h.on('stripe.customers.create', async () => ({id: 'cus_shop'}));
    h.on('stripe.paymentMethods.retrieve', async () => ({card: {last4: '4242'}}));
    await call('POST', '/payment-methods', customer, data({
        business_id: shop.businessId, stripe_payment_method_id: 'pm_shop', payment_method_type: 'card',
    }));
    const method = await h.knex('payment_methods').first();
    await call('POST', '/users/create-customer-object', customer, {business_id: shop.businessId});

    const booked = await book(shop, customer, slot(4, 11), 'card', {payment_method_id: method.id});
    assert.ok(booked.status < 300, booked.text);
    const booking = await h.knex('bookings').first();

    await call('POST', `/payment-methods/${method.id}/stripe-create-payment-intent`, customer,
        {payment_method_id: 'pm_shop', business_id: shop.businessId, booking_id: booking.id, amount_in_cents: 3000});
    const [intent] = h.called('stripe.paymentIntents.create');
    assert.strictEqual(intent.args[0].amount, 3000);
    assert.ok(!('application_fee_amount' in intent.args[0]), 'platform fee still charged');
    assert.strictEqual(intent.args[1].stripeAccount, 'acct_shop');

    const pending = {id: 'pi_1', amount: 3000, currency: 'usd', customer: method.stripe_customer_id, payment_method: 'pm_shop', status: 'succeeded',
        metadata: {booking_id: String(booking.id)}};
    h.on('stripe.paymentIntents.retrieve', async () => pending);
    h.on('stripe.paymentIntents.confirm', async () => pending);
    await call('POST', `/payment-methods/${method.id}/stripe-confirm-payment-intent`, customer, {
        payment_intent_id: 'pi_1', payment_method_id: 'pm_shop', booking_id: booking.id,
        local_payment_method_id: method.id, business_id: shop.businessId,
    });
    assert.strictEqual((await h.knex('transactions').where({booking_id: booking.id})).length, 1);

    h.on('stripe.refunds.create', async () => ({id: 're_1', amount: 3000, status: 'succeeded'}));
    await call('DELETE', `/bookings/${booking.id}`, customer);
    const [refund] = h.called('stripe.refunds.create');
    assert.deepStrictEqual([refund.args[0], refund.args[1].stripeAccount], [{payment_intent: 'pi_1'}, 'acct_shop']);
    const after = await h.knex('bookings').where({id: booking.id}).first();
    assert.deepStrictEqual([after.stripe_refund_id, Boolean(after.cancelled_at)], ['re_1', true]);
});

test('platform administration, billing and demo endpoints are gone', async () => {
    const owner = await registerOwner();
    const {businessId} = await setUpBusiness(owner);
    const removed = [
        ['GET', '/stripe-prices'],
        ['POST', `/businesses/${businessId}/stripe-create-subscription`],
        ['POST', `/businesses/${businessId}/stripe-cancel-subscription`],
        ['POST', '/users/demo-login'],
        ['POST', '/users/demo-login-app'],
    ];
    for (const [method, url] of removed) {
        const res = await h.api(method, url, {token: owner, body: method === 'POST' ? {} : undefined});
        assert.ok([404, 405].includes(res.status), `${method} ${url} -> ${res.status}`);
    }
    for (const url of ['/users?is_app_admin=true', '/users?is_owner=true']) {
        assert.ok((await h.api('GET', url, {token: owner})).status >= 400, url);
    }
});
