import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import yaml from 'js-yaml';

// Node.js v22.15+/v24+ built-in fetch (undici) ignores HTTP_PROXY / HTTPS_PROXY unless
// NODE_USE_ENV_PROXY=1 (or --use-env-proxy) is enabled before undici initializes.
const hasEnvProxy = Boolean(
    process.env.HTTPS_PROXY || process.env.https_proxy || process.env.HTTP_PROXY || process.env.http_proxy
);
if (hasEnvProxy && !process.env.NODE_USE_ENV_PROXY && !process.execArgv.includes('--use-env-proxy') && !process.env.__SUBSINKER_SMOKE_REEXEC) {
    const child = spawnSync(process.execPath, [...process.execArgv, ...process.argv.slice(1)], {
        stdio: 'inherit',
        env: { ...process.env, NODE_USE_ENV_PROXY: '1', __SUBSINKER_SMOKE_REEXEC: '1' }
    });
    process.exit(child.status ?? 1);
}

const base = new URL(process.argv[2]).origin;
if (!base.startsWith('https://')) throw new Error('HTTPS is required.');
const devVars = fs.existsSync('.dev.vars') ? fs.readFileSync('.dev.vars', 'utf8') : '';
const password = process.env.ADMIN_PASSWORD
    || devVars.match(/^ADMIN_PASSWORD=["']?([^\r\n"']+)["']?$/m)?.[1];
const apiToken = process.env.API_TOKEN
    || process.env.SUBSINKER_API_TOKEN
    || devVars.match(/^API_TOKEN=["']?([^\r\n"']+)["']?$/m)?.[1];
assert.ok(password || apiToken, 'Missing local ADMIN_PASSWORD or API_TOKEN');
const headers = password
    ? {
        authorization: `Basic ${Buffer.from(`admin:${password}`).toString('base64')}`,
        'content-type': 'application/json',
        origin: base
    }
    : {
        authorization: `Bearer ${apiToken}`,
        'content-type': 'application/json',
        origin: base
    };
const request = async (path, options = {}) => {
    let lastErr;
    for (let attempt = 0; attempt < 3; attempt++) {
        try {
            return await fetch(`${base}${path}`, {
                redirect: 'error',
                signal: AbortSignal.timeout(60000),
                ...options
            });
        } catch (err) {
            lastErr = err;
            const code = err?.cause?.code || err?.code || '';
            if (attempt < 2 && (code === 'ECONNRESET' || code === 'UND_ERR_SOCKET' || code === 'ETIMEDOUT')) {
                await new Promise(r => setTimeout(r, 400 * (attempt + 1)));
                continue;
            }
            throw err;
        }
    }
    throw lastErr;
};
const keys = [];
const checks = [];
const record = '.wrangler/verification/profile-smoke.json';
fs.mkdirSync('.wrangler/verification', { recursive: true });
const persist = () => fs.writeFileSync(record, JSON.stringify({ base, keys, checks }, null, 2), { mode: 0o600 });
const pass = name => { checks.push(name); persist(); console.log(`PASS ${name}`); };
const node = (name, host) => `hy2://synthetic-only@${host}:443#${encodeURIComponent(name)}`;
const conversion = (input, mode = 'custom') => `${base}/clash?${new URLSearchParams({ config: input, clash_mode: mode })}`;
const save = (input, mode, code) => request('/shorten-v2', { method: 'POST', headers,
    body: JSON.stringify({ url: conversion(input, mode), shortCode: code }) });
const create = async (input, mode) => {
    const response = await save(input, mode);
    assert.equal(response.status, 200, `Creation failed (${mode}, HTTP ${response.status})`);
    const code = (await response.text()).trim();
    assert.match(code, /^[A-Za-z0-9_-]{24,128}$/);
    keys.push(code); persist();
    return code;
};
persist();
assert.equal((await request('/')).status, 401);
assert.equal((await request('/clash/validate', { method: 'POST',
    headers: { 'content-type': 'application/json' }, body: '{}' })).status, 401);
const challengeRes = await request('/auth/challenge');
assert.equal(challengeRes.status, 200);
const challengeJson = await challengeRes.json();
assert.equal(challengeJson.ok, true);
assert.equal(typeof challengeJson.passkeySupported, 'boolean');
if (password) {
    const homepage = await request('/', { headers });
    assert.equal(homepage.status, 200);
    const html = await homepage.text();
    assert.ok(html.includes('SubSinker'));
    assert.ok(html.includes('纯净节点池'));
    assert.ok(html.includes('通行密钥'));
} else {
    assert.equal((await request('/', { headers })).status, 403);
}
pass('Authenticated mode selector, SubSinker branding, Passkey challenge, and protected validation');

const fixture = await create([node('日本 JP', 'a.example.com'), node('香港 HK', 'b.example.com')].join('\n'), 'standard');
const fixturePath = `/c/${fixture}`;
const original = await (await request(fixturePath)).text();
assert.equal(yaml.load(original).proxies.length, 2);
pass('Legacy short link remains usable');

const input = `${base}${fixturePath}\n${node('日本 JP', 'manual.example.com')}`;
const code = await create(input, 'inline');
const configs = [];
for (const agent of ['ClashParty', 'FlClash']) {
    const response = await request(`/c/${code}`, { headers: { 'user-agent': agent } });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    const config = yaml.load(await response.text());
    assert.equal(config.proxies.length, 3, 'Remote airport nodes were omitted');
    assert.equal(Object.keys(config['proxy-providers'] || {}).length, 0);
    for (const key of ['dns', 'tun', 'listeners', 'external-controller']) assert.equal(config[key], undefined);
    configs.push(config);
}
assert.deepEqual(configs[0], configs[1]);
pass('inline: real HTTPS subscription + manual node, identical two-client output');
assert.equal((await save('proxies: []', 'inline', code)).status, 422);
const retained = await request(`/c/${code}`);
assert.equal(retained.status, 200);
assert.deepEqual(yaml.load(await retained.text()), configs[0]);
pass('inline: invalid replacement does not overwrite the saved input');

assert.equal(await (await request(fixturePath)).text(), original);
pass('Legacy fixture unchanged after inline publication');
console.log(JSON.stringify({ ok: true, checks: checks.length, cleanupRecord: record,
    note: 'Synthetic nodes only. No real proxy connection or client UI was tested.' }));
