// Outgoing email through Mailgun. Without MAILGUN_API_KEY and MAIL_DOMAIN nothing is sent.
const Mailgun = require('mailgun.js');
const {brandName} = require('./brand');

const domain = process.env.MAIL_DOMAIN;
const mg = process.env.MAILGUN_API_KEY && domain
    ? new Mailgun(FormData).client({
        username: process.env.MAIL_USERNAME || 'api',
        key: process.env.MAILGUN_API_KEY,
        domain,
        url: process.env.MAIL_URL,
        testMode: process.env.NODE_ENV !== 'production'
    })
    : null;

async function sendEmail(emailData) {
    if (!mg) {
        console.log('Email is not configured; message not sent');
        return null;
    }
    // Outside production, mail goes to MAIL_OVERRIDE_TO when it is set.
    const to = process.env.NODE_ENV !== 'production' && process.env.MAIL_OVERRIDE_TO
        ? process.env.MAIL_OVERRIDE_TO
        : emailData.to;
    return mg.messages.create(domain, {
        from: process.env.MAIL_FROM || `${brandName()} <mail@${domain}>`,
        to: [to],
        subject: emailData.subject,
        text: emailData.text,
        html: emailData.html
    });
}

module.exports = {
    sendEmail,
};
