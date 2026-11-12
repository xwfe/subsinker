import assert from 'node:assert/strict';
import fs from 'node:fs';
import yaml from 'js-yaml';

const base = new URL(process.argv[2]).origin;
if (!base.startsWith('https://')) throw new Error('HTTPS is required.');
const password = fs.readFileSync('.dev.vars', 'utf8').match(/^ADMIN_PASSWORD="?([A-Za-z0-9_-]+)"?$/m)?.[1];
assert.ok(password, 'Missing local ADMIN_PASSWORD');
const headers = { authorization: `Basic ${Buffer.from(`admin:${password}`).toString('base64')}`,
    'content-type': 'application/json', origin: base };
const request = (path, options = {}) => fetch(`${base}${path}`, {
    redirect: 'error', signal: AbortSignal.timeout(60000), ...options
});
const keys = [];
const checks = [];
const record = '.wrangler/verification/profile-smoke.json';
fs.mkdirSync('.wrangler/verification', { recursive: true });
const persist = () => fs.writeFileSync(record, JSON.stringify({ base, keys, checks }, null, 2), { mode: 0o600 });
const pass = name => { checks.push(name); persist(); console.log(`PASS ${name}`); };
const node = (name, host) => `hy2://synthetic-only@${host}:443#${encodeURIComponent(name)}`;
const conversion = (input, mode = 'standard') => `${base}/clash?${new URLSearchParams({ config: input, clash_mode: mode })}`;
const save = (input, mode, code) => request('/shorten-v2', { method: 'POST', headers,
    body: JSON.stringify({ url: conversion(input, mode), shortCode: code }) });
const create = async (input, mode) => {
    const response = await save(input, mode);
    assert.equal(response.status, 200, `Creation failed (${mode}, HTTP ${response.status})`);
    const code = (await response.text()).trim();
    assert.match(code, /^[a-f0-9]{32}$/);
    keys.push(code); persist();
    return code;
};
persist();
assert.equal((await request('/')).status, 401);
assert.equal((await request('/clash/validate', { method: 'POST',
    headers: { 'content-type': 'application/json' }, body: '{}' })).status, 401);
const homepage = await request('/', { headers });
assert.equal(homepage.status, 200);
assert.ok((await homepage.text()).includes('完整节点（配合本地 smart.js）'));
pass('Authenticated mode selector and protected validation');

const fixture = await create([node('日本 JP', 'a.example.com'), node('香港 HK', 'b.example.com')].join('\n'), 'standard');
const fixturePath = `/c/${fixture}`;
const original = await (await request(fixturePath)).text();
assert.equal(yaml.load(original).proxies.length, 2);
pass('Legacy short link remains usable');

const input = `${base}${fixturePath}\n${node('日本 JP', 'manual.example.com')}`;
for (const mode of ['inline', 'smart']) {
    const code = await create(input, mode);
    const configs = [];
    for (const agent of ['ClashParty', 'FlClash']) {
        const response = await request(`/c/${code}`, { headers: { 'user-agent': agent } });
        assert.equal(response.status, 200);
        assert.equal(response.headers.get('cache-control'), 'no-store');
        const config = yaml.load(await response.text());
        assert.equal(config.proxies.length, 3, 'Remote airport nodes were omitted');
        assert.equal(Object.keys(config['proxy-providers'] || {}).length, 0);
        for (const key of ['dns', 'tun', 'listeners', 'external-controller']) assert.equal(config[key], undefined);
        if (mode === 'smart') {
            const group = name => config['proxy-groups'].find(item => item.name === name);
            assert.equal(group('JP').proxies.length, 2);
            assert.deepEqual(group('住宅出口').proxies, ['REJECT']);
            assert.ok(!group('AUTO').proxies.includes('DIRECT'));
        }
        configs.push(config);
    }
    assert.deepEqual(configs[0], configs[1]);
    pass(`${mode}: real HTTPS subscription + manual node, identical two-client output`);
    assert.equal((await save('proxies: []', mode, code)).status, 422);
    const retained = await request(`/c/${code}`);
    assert.equal(retained.status, 200);
    assert.deepEqual(yaml.load(await retained.text()), configs[0]);
    pass(`${mode}: invalid replacement does not overwrite the saved input`);
}
assert.equal(await (await request(fixturePath)).text(), original);
pass('Legacy fixture unchanged after new-mode publication');
console.log(JSON.stringify({ ok: true, checks: checks.length, cleanupRecord: record,
    note: 'Synthetic nodes only. No real proxy connection or client UI was tested.' }));
