const net = require('net');

// The address a request came from. A header can say anything, so only what a proxy named
// by the operator has added is believed.

// TRUST_PROXY: `true` for one reverse proxy in front of the server, or how many there are.
function proxyCount(value) {
    if (value === undefined || value === '' || value === 'false' || value === '0') return 0;
    if (value === 'true') return 1;
    return /^\d+$/.test(value) ? Number(value) : null;
}

// Each proxy appends to X-Forwarded-For; entries before those came from the client.
function trustProxy(app, value) {
    const count = proxyCount(value) || 0;
    app.proxy = count > 0;
    app.maxIpsCount = count;
}

// Without a usable address from the proxy, the connection's own. IPv4 has one spelling.
function getClientIp(ctx) {
    const address = [ctx.ip, ctx.req?.socket?.remoteAddress].find((value) => net.isIP(value ?? ''));
    return address ? address.replace(/^::ffff:(?=[\d.]+$)/i, '') : 'unknown';
}

// What rate limits count as one client. A single IPv6 customer has a whole /64 to send from.
function getClientNetwork(ctx) {
    const address = getClientIp(ctx);
    if (!net.isIPv6(address)) return address;
    const [head, tail] = address.split('::').map((part) => part.split(':').filter(Boolean));
    const groups = tail ? [...head, ...Array(Math.max(0, 8 - head.length - tail.length)).fill('0'), ...tail] : head;
    return `${groups.slice(0, 4).map((group) => parseInt(group, 16).toString(16)).join(':')}::/64`;
}

module.exports = {getClientIp, getClientNetwork, proxyCount, trustProxy};
