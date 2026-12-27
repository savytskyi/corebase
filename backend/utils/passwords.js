// The password rules, for every place where one is chosen.
const bcrypt = require('bcryptjs');
const {ValidationError} = require('./errors');

const MIN_LENGTH = 8;
const MAX_BYTES = 72; // bcrypt ignores the rest
const COMMON = new Set(['password', 'password1', 'password12', 'password123', 'passw0rd', '12345678', '123456789',
    '1234567890', '123123123', '11223344', '87654321', '987654321', 'qwertyui', 'qwertyuiop', 'qwerty123', 'qwerty12',
    '1q2w3e4r', '1qaz2wsx', 'abc12345', 'abcd1234', 'iloveyou', 'sunshine', 'princess', 'football', 'baseball',
    'letmein1', 'welcome1', 'admin123', 'changeme', 'corebase']);

function requireStrongPassword(password, email) {
    if (typeof password !== 'string' || password.length < MIN_LENGTH) {
        throw new ValidationError(`Please use a more secure password: at least ${MIN_LENGTH} characters`);
    }
    if (Buffer.byteLength(password) > MAX_BYTES) throw new ValidationError('Please use a shorter password');
    const plain = password.toLowerCase();
    if (COMMON.has(plain) || new Set(plain).size < 3 || (email && plain === email.toLowerCase())) {
        throw new ValidationError('Please use a more secure password: this one is easy to guess');
    }
}

const hashPassword = (password) => bcrypt.hash(password, 10);

// Compared against when there is no account, so that the answer takes as long.
const NO_ACCOUNT_HASH = bcrypt.hashSync(require('crypto').randomUUID(), 10);

const passwordMatches = (password, hash) =>
    bcrypt.compare(typeof password === 'string' ? password : '', hash || NO_ACCOUNT_HASH);

module.exports = {requireStrongPassword, hashPassword, passwordMatches};
