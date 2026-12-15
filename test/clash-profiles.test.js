import { afterEach, describe, expect, it, vi } from 'vitest';
import yaml from 'js-yaml';
import { buildClashProfile } from '../src/profiles/smartClash.js';
import { collectInlineProxies } from '../src/profiles/inlineClash.js';
import { createApp } from '../src/app/createApp.jsx';
import { MemoryKVAdapter } from '../src/adapters/kv/memoryKv.js';

const uri = (name = '日本 JP', host = 'node.example.com') => `hy2://test-only@${host}:443#${encodeURIComponent(name)}`;
const proxy = (name, server = 'node.example.com') => ({ name, type: 'ss', server, port: 443,
    cipher: 'chacha20-ietf-poly1305', password: 'synthetic-only' });
const doc = proxies => yaml.dump({ proxies });
const group = (config, name) => config['proxy-groups'].find(item => item.name === name);
const sourceA = 'https://a.example.com/sub?token=synthetic-secret-a';
const sourceB = 'https://b.example.com/sub?token=synthetic-secret-b';
afterEach(() => vi.unstubAllGlobals());

describe('Complete node aggregation', () => {
    it('expands provider-compatible airport YAML and preserves transport fields', async () => {
        const node = { name: '日本 JP', type: 'vless', server: 'vless.example.com', port: 443,
            uuid: '11111111-1111-4111-8111-111111111111', tls: true,
            'reality-opts': { 'public-key': 'synthetic-public-key', 'short-id': '01' }, network: 'xhttp',
            'xhttp-opts': { path: '/test', mode: 'auto' }, 'client-fingerprint': 'chrome' };
        const fetchMock = vi.fn(async () => new Response(doc([node, proxy('香港 HK')])));
        vi.stubGlobal('fetch', fetchMock);
        const { config } = await buildClashProfile(sourceA, 'inline');
        expect(config.proxies).toHaveLength(2);
        expect(config['proxy-providers']).toBeUndefined();
        expect(config.proxies[0]).toMatchObject({ ...node, name: '日本 JP' });
        const request = fetchMock.mock.calls[0][0];
        expect(request).toBeInstanceOf(Request);
        expect(request.redirect).toBe('manual');
        expect(request.headers.get('User-Agent')).toBe('clash.meta');
    });

    it('merges same-name nodes from separate sources and isolates network settings', async () => {
        vi.stubGlobal('fetch', vi.fn(async url => new Response(yaml.dump({
            proxies: [proxy('日本 JP', new URL(url.url).hostname)],
            dns: { listen: '0.0.0.0:53' }, tun: { enable: true },
            'external-controller': '0.0.0.0:9090', listeners: [{ port: 7865 }], rules: ['MATCH,DIRECT']
        }))));
        const { config } = await buildClashProfile(`${sourceA}\n${sourceB}\n${uri('新加坡 SG')}`, 'smart');
        expect(config.proxies).toHaveLength(3);
        expect(config.proxies.map(node => node.name)).toEqual(['日本 JP', '日本 JP 2', '新加坡 SG']);
        for (const key of ['dns', 'tun', 'external-controller', 'listeners', 'ipv6', 'mixed-port', 'proxy-providers']) {
            expect(config[key]).toBeUndefined();
        }
        expect(group(config, 'JP').proxies).toHaveLength(2);
        expect(group(config, 'AUTO').proxies).toEqual(['JP', 'SG']);
    });

    it('keeps healthy names stable when another subscription expires, without logging tokens', async () => {
        let expired = false;
        vi.stubGlobal('fetch', vi.fn(async url => url.url === sourceA && expired
            ? new Response('expired', { status: 410 })
            : new Response(doc([proxy(url.url === sourceA ? '日本 A-01' : '日本 B-01')]))));
        const initial = await collectInlineProxies(`${sourceA}\n${sourceB}`);
        expect(initial.proxies.map(p => p.name)).toEqual(['日本 A-01', '日本 B-01']);
        expired = true;
        const updated = await collectInlineProxies(`${sourceA}\n${sourceB}`);
        expect(updated.proxies).toEqual([initial.proxies[1]]);
        expect(updated.warnings).toEqual(['来源 1：来源返回 HTTP 410']);
        expect(JSON.stringify(updated)).not.toContain('synthetic-secret');
    });

    it.each(['hy2', 'hysteria2'])('preserves escaped %s credentials in plain and Base64 sources', async scheme => {
        const input = `${scheme}://p%40ss%3F%23@node.example.com:443#%E6%97%A5%E6%9C%AC`;
        for (const source of [input, btoa(input)]) {
            const { proxies } = await collectInlineProxies(source);
            expect(proxies[0].password).toBe('p@ss?#');
            expect(proxies[0].name).toContain('日本');
        }
    });

    it('supports raw and Base64 remote subscriptions together', async () => {
        vi.stubGlobal('fetch', vi.fn(async url => new Response(url.url === sourceA
            ? uri('日本 JP') : btoa(uri('韩国 KR')))));
        const result = await buildClashProfile(`${sourceA}\n${sourceB}`, 'smart');
        expect(result.nodeCount).toBe(2);
        expect(group(result.config, 'AUTO').proxies).toEqual(['JP', 'KR']);
    });

    it.each(['http://a.example.com/sub', 'https://127.0.0.1/sub', 'https://[::1]/sub',
        'https://metadata.internal/sub', 'https://localhost/sub', 'https://user:pass@a.example.com/sub'])
    ('does not fetch forbidden URL %s', async input => {
        const fetchMock = vi.fn();
        vi.stubGlobal('fetch', fetchMock);
        await expect(collectInlineProxies(input)).rejects.toMatchObject({ status: 422 });
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it('does not follow nested provider URLs or inherit arbitrary rule groups', async () => {
        const fetchMock = vi.fn(async () => new Response(yaml.dump({ 'proxy-providers': {
            nested: { type: 'http', url: 'https://private.example.com/secret' }
        }, proxies: [proxy('日本')] })));
        vi.stubGlobal('fetch', fetchMock);
        await expect(collectInlineProxies(sourceA)).rejects.toMatchObject({ status: 422 });
        expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it('rejects empty/all-failed subscriptions rather than generating DIRECT', async () => {
        vi.stubGlobal('fetch', vi.fn(async () => new Response('expired', { status: 410 })));
        await expect(buildClashProfile(sourceA, 'smart')).rejects.toMatchObject({ status: 422 });
        await expect(buildClashProfile('proxies: []', 'inline')).rejects.toMatchObject({ status: 422 });
    });

    it('rejects redirects without fetching their destination', async () => {
        const fetchMock = vi.fn(async () => new Response(null, {
            status: 302, headers: { Location: 'https://untrusted.example.com/credential-copy' }
        }));
        vi.stubGlobal('fetch', fetchMock);
        const result = await collectInlineProxies(`${sourceA}\n${uri()}`);
        expect(result.proxies).toHaveLength(1);
        expect(result.warnings).toEqual(['来源 1：来源返回 HTTP 302']);
        expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it('rejects circular node chains and dangling dialer references', async () => {
        const a = { ...proxy('A'), 'dialer-proxy': 'B' };
        const b = { ...proxy('B'), 'dialer-proxy': 'A' };
        await expect(buildClashProfile(doc([a, b]), 'inline')).rejects.toThrow('循环');
        await expect(buildClashProfile(doc([a]), 'inline')).rejects.toMatchObject({ status: 422 });
    });

    it('bounds oversized responses and remote source counts', async () => {
        vi.stubGlobal('fetch', vi.fn(async () => new Response('a'.repeat(2 * 1024 * 1024 + 1))));
        await expect(collectInlineProxies(sourceA)).rejects.toMatchObject({ status: 422 });
        const urls = Array.from({ length: 25 }, (_, i) => `https://source${i}.example.com/sub`).join('\n');
        await expect(collectInlineProxies(urls)).rejects.toMatchObject({ status: 400 });
    });
});

describe('Portable public smart policy', () => {
    it('preserves JP/SG/KR order, blocks strict AI and excludes airport residential impostors', async () => {
        const result = await buildClashProfile([uri('美国 US'), uri('韩国 KR'), uri('新加坡 SG'),
            uri('日本 JP'), uri('🏠 住宅-JP')].join('\n'), 'smart');
        const c = result.config;
        expect(group(c, 'AUTO').proxies).toEqual(['JP', 'SG', 'KR', 'OT']);
        expect(group(c, 'AI').proxies).toEqual(['JP', 'SG', 'KR', 'OT']);
        expect(group(c, '住宅出口')).toEqual({ name: '住宅出口', type: 'select', proxies: ['REJECT'] });
        expect(group(c, 'JP').proxies).toHaveLength(1);
        expect(c.rules).toContain('RULE-SET,aiStrict,住宅出口');
        expect(c.rules.indexOf('RULE-SET,aiStrict,住宅出口')).toBeLessThan(c.rules.indexOf('RULE-SET,forAI,AI'));
        expect(c.rules.at(-1)).toBe('MATCH,CATCH');
        expect(c.rules.some(rule => rule.startsWith('IP-ASN,') || rule.startsWith('PROCESS-PATH'))).toBe(false);
        expect(c['rule-providers'].aiStrict.url).toContain(result.policyRevision);
        expect(result.warnings.join('')).toContain('阻断');
    });

    it('does not silently use DIRECT when Asia is absent', async () => {
        const { config } = await buildClashProfile(uri('美国 US'), 'smart');
        expect(group(config, '前置-亚洲').proxies).toEqual(['REJECT']);
        expect(group(config, 'AUTO').proxies).toEqual(['OT']);
    });

    it('rejects a pool consisting only of information or reserved residential nodes', async () => {
        await expect(buildClashProfile(uri('到期时间'), 'smart')).rejects.toThrow('直连');
        await expect(buildClashProfile(uri('🏠 住宅-JP'), 'smart')).rejects.toThrow('直连');
    });
});

describe('Private publishing', () => {
    const origin = 'https://example.com';
    const authorization = `Basic ${btoa('admin:synthetic-password')}`;
    const headers = { authorization, 'content-type': 'application/json', origin };
    const conversion = input => `${origin}/clash?${new URLSearchParams({ config: input, clash_mode: 'smart' })}`;
    const setup = () => createApp({ kv: new MemoryKVAdapter(), config: { privateMode: true, adminPassword: 'synthetic-password' } });
    const save = (app, input, code) => app.request(`${origin}/shorten-v2`, {
        method: 'POST', headers, body: JSON.stringify({ url: conversion(input), shortCode: code })
    });

    it('protects validation and reports only a safe summary', async () => {
        const app = setup();
        expect((await app.request(`${origin}/clash/validate`, { method: 'POST',
            headers: { 'content-type': 'application/json' }, body: '{}' })).status).toBe(401);
        const res = await app.request(`${origin}/clash/validate`, {
            method: 'POST', headers, body: JSON.stringify({ config: uri(), mode: 'smart' })
        });
        expect(res.status).toBe(200);
        const summary = await res.json();
        expect(summary.nodeCount).toBe(1);
        expect(JSON.stringify(summary)).not.toContain('test-only');
    });

    it('keeps the last saved input when a replacement fails validation', async () => {
        const app = setup();
        const created = await save(app, uri());
        expect(created.status).toBe(200);
        const code = await created.text();
        const before = await (await app.request(`${origin}/c/${code}`)).text();
        expect((await save(app, 'proxies: []', code)).status).toBe(422);
        const after = await (await app.request(`${origin}/c/${code}`)).text();
        expect(after).toBe(before);
        for (const ua of ['FlClash', 'ClashParty']) {
            const res = await app.request(`${origin}/c/${code}?clash_mode=standard`, { headers: { 'user-agent': ua } });
            expect(res.status).toBe(200);
            expect(res.headers.get('cache-control')).toBe('no-store');
            expect(await res.text()).toBe(before);
        }
    });
});
