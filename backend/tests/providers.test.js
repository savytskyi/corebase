'use strict';
// The other tests replace the provider SDKs with fakes. Here the real SDKs run, against a
// server on this machine, so that an upgrade that changes one of them does not go unnoticed.
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');

const PNG = Buffer.from('89504e470d0a1a0a0000000d', 'hex');
const requests = [];
let dir;

const server = http.createServer(async (req, res) => {
    const body = Buffer.concat(await Array.fromAsync(req));
    requests.push({method: req.method, url: req.url, headers: req.headers, body});
    res.setHeader('content-type', 'application/json');
    res.end('{"id": "1", "message": "Queued"}');
});

test.before(async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cb-providers-'));
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const url = `http://127.0.0.1:${server.address().port}`;
    // Read by the modules when they load.
    Object.assign(process.env, {
        NODE_ENV: 'production',
        S3_BUCKET: 'bucket', S3_ENDPOINT: url, S3_REGION: 'eu-west-1',
        AWS_ACCESS_KEY_ID: 'test', AWS_SECRET_ACCESS_KEY: 'test',
        MAILGUN_API_KEY: 'key', MAIL_DOMAIN: 'mail.test', MAIL_URL: url, MAIL_FROM: 'Corebase <mail@mail.test>',
        FIREBASE_SERVICE_ACCOUNT_PATH: path.join(dir, 'firebase.json'),
    });
    console.log = () => {};
});
test.beforeEach(() => { requests.length = 0; });
test.after(() => {
    server.closeAllConnections();
    server.close();
    fs.rmSync(dir, {recursive: true, force: true});
});

test('an image is stored, and its address returned', async () => {
    const {uploadFile} = require('../utils/uploader');
    const filepath = path.join(dir, 'upload');
    fs.writeFileSync(filepath, PNG);
    const {Location} = await uploadFile({originalFilename: 'Photo.PNG', filepath});

    const [{method, url, headers, body}] = requests;
    assert.strictEqual(method, 'PUT');
    assert.match(url, /^\/bucket\/[0-9a-f-]{36}\.png(\?|$)/);
    assert.strictEqual(headers['content-type'], 'image/png');
    assert.match(headers.authorization, /\/eu-west-1\/s3\/aws4_request/);
    // As sent: not wrapped in checksum trailers, which some S3 compatible services store as is.
    assert.ok(body.equals(PNG));
    assert.strictEqual(Location, `${process.env.S3_ENDPOINT}${url.split('?')[0]}`);
});

test('an email is sent', async () => {
    const {sendEmail} = require('../utils/mailer');
    await sendEmail({to: 'person@example.test', subject: 'Grüße', text: 'Hello', html: '<p>Hello</p>'});

    const [{method, url, headers, body}] = requests;
    assert.deepStrictEqual([method, url], ['POST', '/v3/mail.test/messages']);
    assert.strictEqual(headers.authorization, `Basic ${Buffer.from('api:key').toString('base64')}`);
    const form = await new Response(body, {headers: {'content-type': headers['content-type']}}).formData();
    assert.deepStrictEqual(Object.fromEntries(form), {from: 'Corebase <mail@mail.test>', to: 'person@example.test',
        subject: 'Grüße', text: 'Hello', html: '<p>Hello</p>'});
});

test('a push goes to Firebase with the service account', async () => {
    const {privateKey} = crypto.generateKeyPairSync('rsa', {modulusLength: 2048});
    fs.writeFileSync(process.env.FIREBASE_SERVICE_ACCOUNT_PATH, JSON.stringify({type: 'service_account', project_id: 'test',
        client_email: 'push@test.iam.gserviceaccount.com', private_key: privateKey.export({type: 'pkcs8', format: 'pem'})}));
    const {Messaging} = require('firebase-admin/messaging');
    let sent;
    test.mock.method(Messaging.prototype, 'sendEachForMulticast', async function (message) {
        sent = {project: this.app.options.credential.projectId, ...message};
        return {responses: [{success: true}, {success: false, error: new Error('unregistered')}]};
    });
    const {sendPush} = require('../utils/push');
    assert.deepStrictEqual(await sendPush(1, ['a', 'b'], 'Title', 'Message'),
        [{token: 'a', error: null}, {token: 'b', error: 'unregistered'}]);
    assert.deepStrictEqual(sent, {project: 'test', notification: {title: 'Title', body: 'Message'}, tokens: ['a', 'b']});
});
