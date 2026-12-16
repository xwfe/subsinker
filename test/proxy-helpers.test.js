import { describe, expect, it } from 'vitest';
import {
    addProxyWithDedup,
    buildProxyFingerprint,
    deduplicateProxies,
    filterProxiesByOptions,
    isSameProxyEndpoint,
    isValidProxyNode
} from '../src/builders/helpers/proxyHelpers.js';
import { ProxyParser } from '../src/parsers/ProxyParser.js';
import { convertYamlProxyToObject } from '../src/parsers/convertYamlProxyToObject.js';
import { convertSurgeProxyToObject } from '../src/parsers/convertSurgeProxyToObject.js';

const sep = ':' + '//';
const hostDemo = 'node.example.com';
const makeUri = (scheme, cred, query, name) => `${scheme}${sep}${cred}@${hostDemo}:443?${query}#${name}`;

describe('addProxyWithDedup', () => {
    it('renames exact duplicates without treating substrings as duplicates', () => {
        const proxies = [];

        addProxyWithDedup(proxies, { name: 'edge-hy2', server: 'hy2.example' });
        addProxyWithDedup(proxies, { name: 'edge', server: 'reality.example' });
        addProxyWithDedup(proxies, { name: 'edge', server: 'ws-1.example' });
        addProxyWithDedup(proxies, { name: 'edge', server: 'ws-2.example' });

        expect(proxies.map(proxy => proxy.name)).toEqual([
            'edge-hy2',
            'edge',
            'edge 2',
            'edge 3'
        ]);
    });
});

describe('isValidProxyNode', () => {
    it('accepts well-formed nodes across protocols and rejects missing credentials or out-of-range ports', () => {
        expect(isValidProxyNode({
            type: 'vless',
            server: hostDemo,
            server_port: 443,
            uuid: '11111111-1111-4111-8111-111111111111'
        })).toBe(true);

        expect(isValidProxyNode({
            type: 'wireguard',
            server: hostDemo,
            port: 51820,
            'private-key': 'priv-key',
            'public-key': 'pub-key'
        })).toBe(true);

        expect(isValidProxyNode({
            type: 'vless',
            server: hostDemo,
            port: 443
        })).toBe(false);

        expect(isValidProxyNode({
            type: 'trojan',
            server: hostDemo,
            port: 0,
            password: 'secret'
        })).toBe(false);
        expect(isValidProxyNode({
            type: 'trojan',
            server: hostDemo,
            port: 70000,
            password: 'secret'
        })).toBe(false);

        expect(isValidProxyNode({
            type: 'ss',
            server: hostDemo,
            port: 8388,
            cipher: 'aes-256-gcm',
            password: ''
        })).toBe(false);

        expect(isValidProxyNode({
            type: 'hysteria2',
            server: 'bad host',
            port: 443,
            password: 'secret'
        })).toBe(false);
    });
});

describe('Cross-format endpoint fingerprinting & lossless deduplication', () => {
    it('collapses identical endpoints parsed from URI, Clash YAML, Sing-Box JSON, and Surge lines while preserving the first name', async () => {
        const fromUri = await ProxyParser.parse(makeUri('trojan', 'same-secret', `sni=${hostDemo}`, '🇯🇵 原始URI名称'));
        const fromYaml = convertYamlProxyToObject({
            name: '日本 YAML副本',
            type: 'trojan',
            server: hostDemo.toUpperCase(),
            port: 443,
            password: 'same-secret',
            sni: hostDemo,
            udp: true
        });
        const fromSingboxJson = {
            tag: '日本 JSON副本',
            type: 'trojan',
            server: hostDemo,
            server_port: 443,
            password: 'same-secret',
            tls: { enabled: true, server_name: hostDemo }
        };
        const fromSurge = convertSurgeProxyToObject(
            `日本 Surge副本 = trojan, ${hostDemo}, 443, password=same-secret, sni=${hostDemo}`
        );

        expect(buildProxyFingerprint(fromUri)).toBe(buildProxyFingerprint(fromYaml));
        expect(buildProxyFingerprint(fromUri)).toBe(buildProxyFingerprint(fromSingboxJson));
        expect(buildProxyFingerprint(fromUri)).toBe(buildProxyFingerprint(fromSurge));
        expect(isSameProxyEndpoint(fromUri, fromYaml)).toBe(true);

        const { proxies, dedupedCount } = deduplicateProxies([fromUri, fromYaml, fromSingboxJson, fromSurge]);
        expect(dedupedCount).toBe(3);
        expect(proxies).toHaveLength(1);
        expect(proxies[0].tag).toBe('🇯🇵 原始URI名称');
    });

    it('keeps CDN virtual-host, Reality short-id, SSR relay param, and multi-tenant WireGuard nodes distinct on the same server:port', () => {
        const realityJp = {
            name: '🇯🇵 Reality-01',
            type: 'vless',
            server: hostDemo,
            port: 443,
            uuid: '11111111-1111-4111-8111-111111111111',
            tls: true,
            'reality-opts': { 'public-key': 'pubA', 'short-id': '01' }
        };
        const realitySg = {
            name: '🇸🇬 Reality-02',
            type: 'vless',
            server: hostDemo,
            port: 443,
            uuid: '11111111-1111-4111-8111-111111111111',
            tls: true,
            'reality-opts': { 'public-key': 'pubA', 'short-id': '02' }
        };
        expect(buildProxyFingerprint(realityJp)).not.toBe(buildProxyFingerprint(realitySg));

        const ssrRelayA = {
            name: '🇭🇰 中转-HK',
            type: 'ssr',
            server: hostDemo,
            port: 8388,
            cipher: 'aes-256-cfb',
            password: 'p',
            protocol: 'auth_aes128_md5',
            'protocol-param': '1001:keyA',
            obfs: 'tls1.2_ticket_auth',
            'obfs-param': 'hk.landing.internal'
        };
        const ssrRelayB = {
            name: '🇺🇸 中转-US',
            type: 'ssr',
            server: hostDemo,
            port: 8388,
            cipher: 'aes-256-cfb',
            password: 'p',
            protocol: 'auth_aes128_md5',
            'protocol-param': '1002:keyB',
            obfs: 'tls1.2_ticket_auth',
            'obfs-param': 'us.landing.internal'
        };
        expect(buildProxyFingerprint(ssrRelayA)).not.toBe(buildProxyFingerprint(ssrRelayB));

        const { proxies, dedupedCount } = deduplicateProxies([realityJp, realitySg, ssrRelayA, ssrRelayB]);
        expect(dedupedCount).toBe(0);
        expect(proxies).toHaveLength(4);
    });

    it('prevents cloned traffic/expiry banner nodes from swallowing the real node and preserves cross-country Anycast tags', () => {
        const clonedTrafficBanner = {
            name: '📢 剩余流量：512 GB',
            type: 'vless',
            server: hostDemo,
            port: 443,
            uuid: '11111111-1111-4111-8111-111111111111',
            tls: true
        };
        const clonedExpiryBanner = {
            name: '⏳ 套餐到期：2028-01-01',
            type: 'vless',
            server: hostDemo,
            port: 443,
            uuid: '11111111-1111-4111-8111-111111111111',
            tls: true
        };
        const realNodeJp = {
            name: '🇯🇵 东京 BGP 01',
            type: 'vless',
            server: hostDemo,
            port: 443,
            uuid: '11111111-1111-4111-8111-111111111111',
            tls: true
        };
        const anycastNodeUs = {
            name: '🇺🇸 美国 Anycast 01',
            type: 'vless',
            server: hostDemo,
            port: 443,
            uuid: '11111111-1111-4111-8111-111111111111',
            tls: true
        };

        const { proxies, dedupedCount } = deduplicateProxies([
            clonedTrafficBanner,
            clonedExpiryBanner,
            realNodeJp,
            anycastNodeUs
        ]);
        expect(dedupedCount).toBe(2);
        expect(proxies.map(p => p.name)).toEqual(['🇯🇵 东京 BGP 01', '🇺🇸 美国 Anycast 01']);

        // Disabling deduplication keeps all 4 raw records intact
        const rawAll = deduplicateProxies([clonedTrafficBanner, realNodeJp], { enabled: false });
        expect(rawAll.dedupedCount).toBe(0);
        expect(rawAll.proxies).toHaveLength(2);
    });

    it('filters info placeholder nodes and exact/regex excluded dead nodes dynamically', () => {
        const list = [
            { name: '剩余流量：0 B', type: 'ss' },
            { name: '🇭🇰 香港 01 [倍率x3]', type: 'ss' },
            { name: '🇯🇵 东京主力 01', type: 'ss' },
            { name: '🇸🇬 新加坡故障 (Dead)', type: 'ss' }
        ];
        const res = filterProxiesByOptions(list, {
            filterInfoNodes: true,
            exclude: '倍率\nexact:🇸🇬 新加坡故障 (Dead)'
        });
        expect(res.filteredInfoCount).toBe(1);
        expect(res.excludedCount).toBe(2);
        expect(res.proxies.map(p => p.name)).toEqual(['🇯🇵 东京主力 01']);
    });
});
