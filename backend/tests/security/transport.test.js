'use strict';
// Client addresses, request bodies and uploaded files.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

// Temporary files land here, so that leftovers can be counted. Set before the app loads.
const uploads = fs.mkdtempSync(path.join(os.tmpdir(), 'cb-uploads-'));
process.env.TMPDIR = uploads;
const h = require('./harness');
const app = require('../../app');

test.before(h.start);
test.beforeEach(h.reset);
test.after(async () => {
    await h.stop();
    fs.rmSync(uploads, {recursive: true, force: true});
});
test.afterEach(() => { app.proxy = false; app.maxIpsCount = 0; delete process.env.S3_BUCKET; });

const login = (headers) => h.api('POST', '/users/login', {headers, body: {username: `u${Math.random()}@synthetic.test`, password: 'x'}});

async function limitedAfter(count, headersOf) {
    process.env.AUTH_ATTEMPT_IP_LIMIT = '5';
    try {
        const statuses = [];
        for (let i = 0; i < count; i++) statuses.push((await login(headersOf(i))).status);
        return statuses.includes(429);
    } finally {
        delete process.env.AUTH_ATTEMPT_IP_LIMIT;
    }
}

for (const header of ['cf-connecting-ip', 'x-real-ip', 'x-forwarded-for']) {
    test(`rate limit by network: ${header} from a direct client is ignored`, async () => {
        assert.ok(await limitedAfter(8, (i) => ({[header]: `203.0.113.${i}`})));
    });
}

test('rate limit by network: behind a trusted proxy only the address it added counts', async () => {
    const {trustProxy} = require('../../utils/request_ip');
    trustProxy(app, 'true');
    assert.ok(await limitedAfter(8, (i) => ({'x-forwarded-for': `203.0.113.${i}, 198.51.100.7`, 'x-real-ip': `203.0.113.${i}`, 'cf-connecting-ip': `203.0.113.${i}`})), 'spoofed');
    await h.reset();
    assert.ok(!(await limitedAfter(8, (i) => ({'x-forwarded-for': `198.51.100.${i}`}))), 'clients behind the proxy are told apart');
});

test('rate limit by network: with two proxies the address before the last one counts', async () => {
    const {trustProxy} = require('../../utils/request_ip');
    trustProxy(app, '2');
    assert.ok(await limitedAfter(8, (i) => ({'x-forwarded-for': `203.0.113.${i}, 198.51.100.7, 10.0.0.2`})), 'spoofed');
});

test('rate limit by network: an IPv6 network counts as one client, IPv4 clients never do', async () => {
    const {trustProxy} = require('../../utils/request_ip');
    trustProxy(app, 'true');
    assert.ok(await limitedAfter(8, (i) => ({'x-forwarded-for': `2001:db8:1:2:${i}::${i}`})), 'one /64 has 2^64 addresses');
    await h.reset();
    assert.ok(!(await limitedAfter(8, (i) => ({'x-forwarded-for': `2001:db8:1:${i}::1`}))));
    await h.reset();
    assert.ok(!(await limitedAfter(8, (i) => ({'x-forwarded-for': `::ffff:198.51.100.${i}`}))));
    await h.reset();
    assert.ok(await limitedAfter(8, (i) => ({'x-forwarded-for': `not-an-address-${i}`})), 'the connection counts instead');
});

// ---- Other websites ----

const from = (origin, method = 'GET', headers = {}) => h.api(method, '/businesses/corebase/version', {headers: {origin, ...headers}});
const allowed = (res) => res.headers.get('access-control-allow-origin');

test('CORS: only the web app and the configured origins may read answers', async () => {
    const env = {...process.env};
    Object.assign(process.env, {PUBLIC_URL: 'https://booking.test/', CORS_ORIGINS: 'https://app.test, https://other.test/'});
    try {
        for (const origin of ['https://booking.test', 'https://app.test', 'https://other.test']) {
            assert.strictEqual(allowed(await from(origin)), origin);
        }
        for (const origin of ['https://evil.test', 'https://booking.test.evil.test', 'http://booking.test', 'http://localhost:4200', 'null']) {
            const res = await from(origin);
            assert.strictEqual(allowed(res), null, origin);
            assert.match(res.headers.get('vary'), /origin/i);
            const preflight = await from(origin, 'OPTIONS', {'access-control-request-method': 'POST', 'access-control-request-headers': 'authorization'});
            assert.strictEqual(allowed(preflight), null, origin);
            assert.strictEqual(preflight.headers.get('access-control-allow-headers'), null);
        }
        const preflight = await from('https://booking.test', 'OPTIONS', {'access-control-request-method': 'PATCH', 'access-control-request-headers': 'authorization,business_id'});
        assert.strictEqual(preflight.status, 204);
        assert.strictEqual(preflight.headers.get('access-control-allow-headers'), 'authorization,business_id');
        // The web app can read errors too.
        const refused = await h.api('GET', '/users/me', {headers: {origin: 'https://booking.test'}});
        assert.deepStrictEqual([refused.status, allowed(refused)], [401, 'https://booking.test']);
    } finally {
        for (const name of ['PUBLIC_URL', 'CORS_ORIGINS']) {
            if (env[name] === undefined) delete process.env[name];
            else process.env[name] = env[name];
        }
    }
});

test('the booking widget is still a script any website may include', async () => {
    const {a} = await h.seed();
    const res = await h.api('GET', `/businesses/${a.business.id}/script.js`, {headers: {origin: 'https://salon.test'}});
    assert.strictEqual(res.status, 200);
    assert.match(res.headers.get('content-type'), /javascript/);
    assert.ok([null, 'cross-origin'].includes(res.headers.get('cross-origin-resource-policy')));
});

// A multipart request; `parts` are [field, file name, content].
async function multipart(url, parts, token) {
    const form = new FormData();
    for (const [field, name, content] of parts) form.append(field, new Blob([content]), name);
    const base = await h.url();
    const res = await fetch(base + url, {method: 'POST', body: form, headers: token ? {authorization: `Bearer ${token}`} : {}}).catch((err) => ({status: 0, text: async () => String(err)}));
    return {status: res.status, text: await res.text()};
}
const leftovers = () => fs.readdirSync(uploads);
const PNG = Buffer.from('89504e470d0a1a0a0000000d', 'hex');

test('uploads: an anonymous file is refused and never written to disk', async () => {
    assert.strictEqual((await multipart('/images/upload', [['file', 'a.png', PNG]])).status, 401);
    for (const url of ['/users/login', '/users/signup', '/', '/nope', '/stripe/connect']) {
        await multipart(url, [['file', 'a.png', PNG]]);
    }
    assert.deepStrictEqual(leftovers(), []);
});

test('uploads: a signed-in upload reaches storage and leaves no temporary file', async () => {
    process.env.S3_BUCKET = 'bucket';
    const user = await h.createUser('person');
    let stored;
    h.on('aws.upload', async (input) => { stored = input; return {Location: 'https://bucket.test/x.png'}; });
    const res = await multipart('/images/upload', [['file', 'Photo.PNG', PNG]], user.token);
    assert.strictEqual(res.status, 200, res.text);
    assert.strictEqual(JSON.parse(res.text).url, 'https://bucket.test/x.png');
    assert.ok(stored.Body.equals(PNG) && stored.Key.endsWith('.png') && stored.ContentType === 'image/png', stored.Key);
    assert.deepStrictEqual(leftovers(), []);
});

test('uploads: failures leave no temporary file either', async () => {
    const user = await h.createUser('person');
    const file = ['file', 'a.png', PNG];
    // Storage is not configured.
    assert.ok((await multipart('/images/upload', [file], user.token)).status >= 400);
    process.env.S3_BUCKET = 'bucket';
    h.on('aws.upload', async () => { throw new Error('storage is down'); });
    assert.ok((await multipart('/images/upload', [file], user.token)).status >= 400);
    // Wrong field, several files, not an image, too large.
    const big = Buffer.concat([PNG, Buffer.alloc(11 * 1024 * 1024)]);
    for (const parts of [[['other', 'a.png', PNG]], [file, file, file], [['file', 'page.html', '<script>']], [['file', 'big.png', big]]]) {
        const res = await multipart('/images/upload', parts, user.token);
        assert.ok(res.status === 0 || res.status >= 400, `${res.status} ${res.text}`);
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
    assert.deepStrictEqual(leftovers(), []);
});

test('uploads: the content decides what a file is, not its name', async () => {
    process.env.S3_BUCKET = 'bucket';
    const user = await h.createUser('person');
    let stored;
    h.on('aws.upload', async (input) => { stored = input; return {Location: 'https://bucket.test/x'}; });
    const upload = async (name, content) => { stored = null; return multipart('/images/upload', [['file', name, content]], user.token); };

    for (const [name, content] of [
        ['photo.png', '<html><script>alert(1)</script></html>'],
        ['photo.jpg', '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>'],
        ['photo.gif', 'MZ\x90\0'], ['photo.webp', 'RIFF\x10\0\0\0WAVEfmt '], ['photo.heic', '\0\0\0\x18ftypmp42\0\0\0\0'],
        ['photo.png', ''], ['photo.png', PNG.subarray(0, 6)],
    ]) {
        const res = await upload(name, content);
        assert.strictEqual(res.status, 400, `${name} ${JSON.stringify(String(content))}: ${res.text}`);
        assert.strictEqual(stored, null);
    }

    const box = (brand) => Buffer.from(`\0\0\0\x18ftyp${brand}\0\0\0\0mif1${brand}`, 'latin1');
    for (const [name, content, extension, type] of [
        ['photo.html', PNG, 'png', 'image/png'], ['photo', PNG, 'png', 'image/png'],
        ['IMG_1.HEIC', Buffer.from('ffd8ffe000104a464946', 'hex'), 'jpg', 'image/jpeg'], // as phones do
        ['a.gif', 'GIF89a\x01\0\x01\0', 'gif', 'image/gif'],
        ['a.webp', Buffer.from('RIFF\x1a\0\0\0WEBPVP8 ', 'latin1'), 'webp', 'image/webp'],
        ['a.heic', box('heic'), 'heic', 'image/heic'], ['a.avif', box('avif'), 'avif', 'image/avif'],
    ]) {
        const res = await upload(name, content);
        assert.strictEqual(res.status, 200, `${name}: ${res.text}`);
        assert.ok(stored.Key.endsWith(`.${extension}`) && stored.ContentType === type, `${name}: ${stored.Key} ${stored.ContentType}`);
    }
});
