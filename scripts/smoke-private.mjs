import assert from 'node:assert/strict';
import fs from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';
import yaml from 'js-yaml';

const base = new URL(process.argv[2] || 'http://127.0.0.1:8788').origin;
if (!base.startsWith('https://') && !/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(base)) {
    throw new Error('Use HTTPS or localhost; administrator credentials must not travel over public HTTP.');
}
const secret = fs.readFileSync('.dev.vars', 'utf8').match(/^ADMIN_PASSWORD="?([A-Za-z0-9_-]+)"?$/m)?.[1];
assert.ok(secret, 'Missing local ADMIN_PASSWORD');
const auth = `Basic ${Buffer.from(`admin:${secret}`).toString('base64')}`;
const id = '11111111-1111-4111-8111-111111111111';
const vmess = Buffer.from(JSON.stringify({ v: '2', ps: 'Test-VMess', add: 'vmess.example.com', port: '443', id, aid: '0', scy: 'auto', net: 'ws', type: 'none', host: 'vmess.example.com', path: '/test', tls: 'tls' })).toString('base64');
const nodes = [
    `vless://${id}@vless.example.com:443?encryption=none&security=tls&type=tcp&sni=vless.example.com#Test-VLESS`,
    `vmess://${vmess}`,
    'hysteria2://test-only@hy2-long.example.com:443?sni=hy2-long.example.com#Test-Hysteria2',
    'hy2://test-only@hy2-short.example.com:443#Test-Hy2'
];
const checks = [];
const pass = name => { checks.push(name); console.log(`PASS ${name}`); };
const request = (path, options = {}) => fetch(`${base}${path}`, {
    redirect: 'error', signal: AbortSignal.timeout(30000), ...options
});
const conversion = input => {
    const url = new URL('/clash', base);
    url.searchParams.set('config', input.join('\n'));
    url.searchParams.set('selectedRules', 'minimal');
    return url.toString();
};
const write = (payload, headers = {}) => request('/shorten-v2', {
    method: 'POST',
    headers: { Authorization: auth, 'Content-Type': 'application/json', Origin: base, ...headers },
    body: JSON.stringify(payload)
});

assert.equal((await request('/')).status, 401);
pass('Anonymous administration denied');
const homepage = await request('/', { headers: { Authorization: auth, 'Accept-Language': 'en-US' } });
assert.equal(homepage.status, 200);
assert.ok((await homepage.text()).includes('<html lang="zh-CN"'));
pass('Authenticated homepage defaults to Chinese');
assert.equal((await write({ url: conversion(nodes) }, { Authorization: '' })).status, 401);
assert.equal((await write({ url: conversion(nodes) }, { Origin: 'https://attacker.example' })).status, 403);
assert.equal((await request('/shorten-v2', { headers: { Authorization: auth } })).status, 405);
pass('Anonymous, cross-origin, and GET writes denied');

const created = await write({ url: conversion(nodes) });
assert.equal(created.status, 200, `Short-link creation returned ${created.status}`);
const code = (await created.text()).trim();
assert.match(code, /^[a-f0-9]{32}$/);
fs.mkdirSync('.wrangler/verification', { recursive: true });
const recordPath = `.wrangler/verification/${new URL(base).hostname}.json`;
fs.writeFileSync(recordPath, JSON.stringify({ base, testCode: code, checks }, null, 2), { mode: 0o600 });

for (const ua of ['ClashParty', 'FlClash']) {
    const response = await request(`/c/${code}`, { headers: { 'User-Agent': ua } });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('location'), null);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    const config = yaml.load(await response.text());
    assert.deepEqual(config.proxies.map(proxy => proxy.type), ['vless', 'vmess', 'hysteria2', 'hysteria2']);
    assert.ok(config['proxy-groups'].some(group => group.type === 'url-test'));
    pass(`${ua} user-agent receives four-node configuration without admin credentials`);
}

// KV accepts at most one write per second to a given key.
await delay(1200);
assert.equal((await write({ url: conversion(nodes.slice(0, 3)), shortCode: code })).status, 200);
const updated = await request(`/c/${code}`);
assert.equal(updated.status, 200);
const count = yaml.load(await updated.text()).proxies.length;
assert.equal(count, 3, 'Updated KV value not visible at this location yet');
pass('Same subscription URL reflects updated sources');
fs.writeFileSync(recordPath, JSON.stringify({ base, testCode: code, checks, completedAt: new Date().toISOString() }, null, 2), { mode: 0o600 });
console.log(JSON.stringify({ ok: true, base, checks: checks.length, note: 'Synthetic nodes only; no proxy connectivity or real client UI tested.' }));
