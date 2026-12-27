// The emails of the application, ready for utils/mailer.js: {to, subject, html, text}.
const {brandName, appUrl} = require('../utils/brand');
const {escapeHtml, title, code, paragraph, link, button, spacer, layout} = require('./layout');

const brandLink = () => link(appUrl(), escapeHtml(brandName()));

function emailHTMLForBusinessRegistration(to, loginUrl) {
    const brand = brandName();
    const next = 'You’ll need the password you chose during signup.';
    const unexpected = 'If you did not request an account, you can ignore this message.';
    return {
        to,
        subject: 'Business Registration',
        html: layout({
            heading: brand,
            body: title('Confirm your email') + paragraph(
                `Continue setting up your business in ${brandLink()}.`,
            ) + button(loginUrl, 'Continue setup') + spacer + paragraph(next),
            footer: unexpected,
        }),
        text: `Confirm your email to continue setting up your business in ${brand}.\n\n${loginUrl}\n\n${next}\n\n${unexpected}\n`,
    };
}

function emailHTMLForStripeBusinessVerification(to, businessName) {
    const next = 'Check Payments in your dashboard for available payment and payout options.';
    return {
        to,
        subject: '🛡 Business verified!',
        html: layout({
            heading: businessName,
            body: title('Business verification complete') + paragraph(next),
        }),
        text: `🛡️ Business has been verified!

Good news! ${businessName} ${next}
`,
    };
}

function emailHTMLForLoginUser(to, businessName, verificationCode, userName) {
    return {
        to,
        subject: 'Verification code',
        html: layout({
            heading: businessName,
            body: title('Your sign-in code') + code(escapeHtml(verificationCode)) + spacer
                + paragraph(`Hi ${escapeHtml(userName)}. Enter this code in the app to sign in.`),
            footer: 'If you did not request a code, you can ignore this message.',
        }),
        text: `Hey ${userName ?? ''}!

Below is the requested verification code. Just copy and enter it into the app, and you are ready to go.

Verification Code:
${verificationCode}
`,
    };
}

// `booking`: {businessName, date, timeStart, timeEnd, services, customerName, venueName, url}
function bookingEmail(to, booking, {subject, headline, intro}) {
    const details = [
        `Date: ${booking.date}`,
        `Time: ${booking.timeStart} - ${booking.timeEnd}`,
        `Services: ${booking.services}`,
        `Customer: ${booking.customerName ?? 'New Customer'}`,
        `Venue: ${booking.venueName}`,
    ];
    return {
        to,
        subject,
        html: layout({
            heading: booking.businessName,
            body: title(headline) + spacer + paragraph(intro)
                + `<ul>${details.map((line) => `<li>${escapeHtml(line)}</li>`).join('')}</ul>`
                + paragraph(`Open the booking in the ${link(booking.url, `${escapeHtml(brandName())} dashboard`)}.`),
        }),
        text: `${headline}

${intro}

${details.map((line) => `    ${line}`).join('\n')}

Open the booking in the ${brandName()} dashboard: ${booking.url}
`,
    };
}

const emailHTMLForNewBooking = (to, booking) => bookingEmail(to, booking, {
    subject: 'New Booking',
    headline: 'New Booking!',
    intro: 'You have received a new booking:',
});

const emailHTMLForUpdatedBooking = (to, booking) => bookingEmail(to, booking, {
    subject: 'Booking update',
    headline: 'Customer has updated booking details!',
    intro: 'Below are the new booking details:',
});

const emailHTMLForReassignedBooking = (to, booking) => bookingEmail(to, booking, {
    subject: 'Booking reassigned',
    headline: 'You are no longer on this booking',
    intro: 'The booking has changed, and you are not assigned to it any more. These were its details:',
});

const emailHTMLForCancelledBooking = (to, booking) => bookingEmail(to, booking, {
    subject: '🚫 Booking cancelled',
    headline: '🚫 Customer has cancelled the booking!',
    intro: 'Below are the details of the cancelled booking:',
});

function emailHTMLForNewEmployeeOrManager(to, businessName, userName, adminName, loginUrl, days) {
    const expiry = `The link works for ${days} days. After that, please ask for a new invitation.`;
    return {
        to,
        subject: `${brandName()} account details`,
        html: layout({
            heading: businessName,
            body: paragraph(`Hi ${escapeHtml(userName)}. ${escapeHtml(adminName)} invited you to join ${escapeHtml(businessName)} on ${brandLink()}.`)
                + spacer + paragraph('Use the invitation link to set up or access your account.')
                + paragraph(`<b>Login page:</b> ${link(loginUrl, escapeHtml(loginUrl))}`)
                + paragraph(`<b>Email: </b>${escapeHtml(to)}`) + paragraph(expiry),
            footer: 'If you weren’t expecting this invitation, you can ignore it.',
        }),
        text: `Hi ${userName ?? ''}. ${adminName} invited you to join ${businessName} on ${brandName()}.

Use the invitation link to set up or access your account.

Login page: ${loginUrl}
Email: ${to}

${expiry}
`,
    };
}

function emailHTMLForNotification(to, businessName, color, subject, userName, notificationText) {
    return {
        to,
        subject,
        html: layout({
            heading: businessName,
            color,
            body: title(`Hey ${escapeHtml(userName)}!`) + spacer
                + paragraph(escapeHtml(notificationText).replace(/\r?\n/g, '<br>')),
        }),
        text: `Hey ${userName ?? ''}!

${notificationText}
`,
    };
}

module.exports = {
    emailHTMLForLoginUser,
    emailHTMLForBusinessRegistration,
    emailHTMLForStripeBusinessVerification,
    emailHTMLForNewBooking,
    emailHTMLForUpdatedBooking,
    emailHTMLForReassignedBooking,
    emailHTMLForCancelledBooking,
    emailHTMLForNewEmployeeOrManager,
    emailHTMLForNotification,
};
