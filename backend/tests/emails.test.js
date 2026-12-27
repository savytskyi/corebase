'use strict';
// Every email is complete, and shows what people typed as text.
const assert = require('node:assert');
const {test} = require('node:test');
process.env.PUBLIC_URL = 'https://app.test';
const emails = require('../emails/templates');

const NAME = '<a href="https://evil.test">Win</a>';
const booking = {businessName: NAME, date: 'Monday, Jan 01', timeStart: '10:00', timeEnd: '11:00', services: NAME,
    customerName: NAME, venueName: NAME, url: 'https://app.test/bookings/1'};
const MESSAGES = {
    emailHTMLForLoginUser: ['to@test', NAME, 'abc123', NAME],
    emailHTMLForBusinessRegistration: ['to@test', 'https://app.test/signup'],
    emailHTMLForStripeBusinessVerification: ['to@test', NAME],
    emailHTMLForNewBooking: ['to@test', booking],
    emailHTMLForUpdatedBooking: ['to@test', booking],
    emailHTMLForReassignedBooking: ['to@test', booking],
    emailHTMLForCancelledBooking: ['to@test', booking],
    emailHTMLForNewEmployeeOrManager: ['to@test', NAME, NAME, NAME, 'https://app.test/invite', 7],
    emailHTMLForNotification: ['to@test', NAME, null, 'Subject', NAME, `${NAME}\nsecond line`],
};

test('every template is covered here', () => {
    assert.deepStrictEqual(Object.keys(MESSAGES).sort(), Object.keys(emails).sort());
});

for (const [name, args] of Object.entries(MESSAGES)) {
    test(`${name}: complete, and names are not read as HTML`, () => {
        const {to, subject, html, text} = emails[name](...args);
        assert.strictEqual(to, 'to@test');
        assert.ok(subject);
        for (const content of [html, text]) assert.doesNotMatch(content, /undefined|null|\[object/);
        assert.doesNotMatch(html, /<a href="https:\/\/evil\.test/);
        assert.doesNotMatch(text, /<a href="https:\/\/app\.test/);
    });
}

test('people without a name, and line breaks', () => {
    assert.match(emails.emailHTMLForLoginUser('to@test', 'Shop', 'abc123', null).text, /^Hey !/);
    assert.match(emails.emailHTMLForNotification('to@test', 'Shop', '#123456', 'S', 'Jo', 'one\ntwo').html, /one<br>two/);
});
