const fs = require('fs');
const path = require('path');
const {initializeApp, cert} = require('firebase-admin/app');
const {getMessaging} = require('firebase-admin/messaging');
const {logError} = require('./log');

// Push is optional. FIREBASE_SERVICE_ACCOUNT_PATH is the default service account;
// FIREBASE_SERVICE_ACCOUNT_DIR/<business id>.json overrides it for a business whose
// mobile app lives in a different Firebase project.
const apps = {};

function serviceAccountFile(businessId) {
    const dir = process.env.FIREBASE_SERVICE_ACCOUNT_DIR;
    if (dir) {
        const own = path.resolve(dir, `${parseInt(businessId)}.json`);
        if (fs.existsSync(own)) return own;
    }
    const fallback = process.env.FIREBASE_SERVICE_ACCOUNT_PATH;
    return fallback ? path.resolve(fallback) : null;
}

function firebaseApp(file) {
    if (!apps[file]) {
        const serviceAccount = JSON.parse(fs.readFileSync(file, 'utf8'));
        apps[file] = initializeApp({credential: cert(serviceAccount)}, file);
    }
    return apps[file];
}

const BATCH_SIZE = 500; // the most Firebase takes at once

// Resolves with what became of each token, in order: {token, error}, where error is null for a
// message Firebase accepted. Never rejects.
async function sendPush(businessId, tokens, title, message) {
    const results = [];
    for (let i = 0; i < tokens.length; i += BATCH_SIZE) {
        const batch = tokens.slice(i, i + BATCH_SIZE);
        results.push(...await sendBatch(businessId, batch, {title, body: message}));
    }
    return results;
}

async function sendBatch(businessId, tokens, notification) {
    try {
        const file = serviceAccountFile(businessId);
        if (!file) {
            console.log('Push notifications are not configured; message not sent');
            return tokens.map((token) => ({token, error: 'Push notifications are not configured'}));
        }
        const {responses} = await getMessaging(firebaseApp(file)).sendEachForMulticast({notification, tokens});
        return tokens.map((token, i) => {
            if (responses[i]?.success) return {token, error: null};
            const error = responses[i]?.error;
            logError('Push failed', error ?? 'no reason given');
            return {token, error: error?.message || 'Push failed'};
        });
    } catch (err) {
        logError('Push failed', err);
        return tokens.map((token) => ({token, error: err.message || 'Push failed', uncertain: true}));
    }
}

module.exports = {sendPush};
