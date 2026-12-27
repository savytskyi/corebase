const {PhoneNumberFormat, PhoneNumberUtil} = require('google-libphonenumber');
const {ValidationError} = require('./errors');

const phoneUtil = PhoneNumberUtil.getInstance();

// The parsed number, or null for what is not one.
function parse(phoneNumber) {
    try {
        const number = phoneUtil.parseAndKeepRawInput(phoneNumber);
        return phoneUtil.isValidNumber(number) ? number : null;
    } catch {
        return null;
    }
}

function normalizePhoneNumber(phoneNumber) {
    const number = parse(phoneNumber);
    if (!number) throw new ValidationError('Please enter a valid phone number');
    return phoneUtil.format(number, PhoneNumberFormat.E164);
}

// The number as it is stored, or null when none was given.
function optionalPhoneNumber(phoneNumber) {
    return phoneNumber === null || phoneNumber === undefined || phoneNumber === '' ? null : normalizePhoneNumber(phoneNumber);
}

module.exports = {normalizePhoneNumber, optionalPhoneNumber};
