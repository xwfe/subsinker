import { describe, expect, it } from 'vitest';
import {
    addProxyWithDedup,
    buildProxyFingerprint,
    deduplicateProxies,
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

describe('Cross-format endpoint fingerprinting & deduplication', () => {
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

    it('keeps CDN virtual-host nodes distinct when SNI or WebSocket path differs on the same server:port', () => {
        const cdnA = {
            tag: 'CDN-Line-A',
            type: 'vless',
            server: hostDemo,
            port: 443,
            uuid: '11111111-1111-4111-8111-111111111111',
            tls: { enabled: true, server_name: 'vless.example.com' },
            transport: { type: 'ws', path: '/vless-a' }
        };
        const cdnB = {
            tag: 'CDN-Line-B',
            type: 'vless',
            server: hostDemo,
            port: 443,
            uuid: '11111111-1111-4111-8111-111111111111',
            tls: { enabled: true, server_name: 'vmess.example.com' },
            transport: { type: 'ws', path: '/vless-a' }
        };

        expect(isSameProxyEndpoint(cdnA, cdnB)).toBe(false);
        const { proxies, dedupedCount } = deduplicateProxies([cdnA, cdnB]);
        expect(dedupedCount).toBe(0);
        expect(proxies).toHaveLength(2);
    });
});
