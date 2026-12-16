import { afterEach, describe, expect, it, vi } from 'vitest';
import yaml from 'js-yaml';
import { createApp } from '../src/app/createApp.jsx';
import { MemoryKVAdapter } from '../src/adapters/kv/memoryKv.js';
import { ProxyParser } from '../src/parsers/ProxyParser.js';
import { encodeBase64, decodeBase64 } from '../src/utils.js';
import { buildClashProfile } from '../src/profiles/inlineClash.js';
import { buildNodePreview } from '../src/services/nodePreviewService.js';
import { formLogicFn } from '../src/components/formLogic.js';

afterEach(() => vi.unstubAllGlobals());

const sep = ':' + '//';
const hostDemo = 'node.example.com';
const makeUri = (scheme, rest) => `${scheme}${sep}${rest}`;
const origin = makeUri('https', 'example.com');
const remoteA = [makeUri('https', 'a.example.com'), 'sub'].join('/');

function endpointUrl(pathname, params = {}) {
    const u = new URL(pathname, origin);
    for (const [k, v] of Object.entries(params)) {
        u.searchParams.set(k, v);
    }
    return u.toString();
}

function buildSsrLink({ server = hostDemo, port = 8388, protocol = 'origin', method = 'aes-256-cfb', obfs = 'plain', password = 'ssr-secret', remarks = '日本 SSR' } = {}) {
    const toSafeB64 = str => encodeBase64(str).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    const raw = `${server}:${port}:${protocol}:${method}:${obfs}:${toSafeB64(password)}/?remarks=${toSafeB64(remarks)}&obfsparam=${toSafeB64('example.com')}`;
    return makeUri('ssr', toSafeB64(raw));
}

describe('Multi-protocol & heterogeneous node merging', () => {
    it('parses SOCKS5, HTTP-Proxy, SSR, WireGuard, and Hysteria v1 share links', async () => {
        const socks = await ProxyParser.parse(makeUri('socks5', `alice:pass123@${hostDemo}:1080?tls=1&sni=${hostDemo}#美国 SOCKS5`));
        expect(socks).toMatchObject({
            tag: '美国 SOCKS5',
            type: 'socks',
            version: '5',
            server: hostDemo,
            server_port: 1080,
            username: 'alice',
            password: 'pass123',
            tls: { enabled: true, server_name: hostDemo, insecure: false }
        });

        const httpProxy = await ProxyParser.parse(makeUri('https-proxy', `bob:secret@${hostDemo}:8443#香港 HTTPS`));
        expect(httpProxy).toMatchObject({
            tag: '香港 HTTPS',
            type: 'http',
            server: hostDemo,
            server_port: 8443,
            username: 'bob',
            password: 'secret',
            tls: { enabled: true, insecure: false }
        });

        const ssr = await ProxyParser.parse(buildSsrLink());
        expect(ssr).toMatchObject({
            tag: '日本 SSR',
            type: 'ssr',
            server: hostDemo,
            server_port: 8388,
            method: 'aes-256-cfb',
            password: 'ssr-secret',
            protocol: 'origin',
            obfs: 'plain',
            obfs_param: 'example.com'
        });

        const wg = await ProxyParser.parse(makeUri('wireguard', `privKey123@${hostDemo}:51820?publicKey=pubKey456&address=10.0.0.2/32,fd00::2/128&mtu=1420&reserved=1,2,3#新加坡 WG`));
        expect(wg).toMatchObject({
            tag: '新加坡 WG',
            type: 'wireguard',
            server: hostDemo,
            server_port: 51820,
            private_key: 'privKey123',
            peer_public_key: 'pubKey456',
            ip: '10.0.0.2',
            ipv6: 'fd00::2',
            mtu: 1420,
            reserved: [1, 2, 3]
        });

        const hy1 = await ProxyParser.parse(makeUri('hysteria', `${hostDemo}:36712?protocol=udp&auth=hy1-secret&peer=${hostDemo}&upmbps=50&downmbps=200#韩国 Hy1`));
        expect(hy1).toMatchObject({
            tag: '韩国 Hy1',
            type: 'hysteria',
            server: hostDemo,
            server_port: 36712,
            auth_str: 'hy1-secret',
            up_mbps: 50,
            down_mbps: 200
        });
    });

    it('merges remote YAML subscription, Base64 block, multi-protocol URIs, inline YAML, JSON outbound, and Surge line while keeping original node names', async () => {
        vi.stubGlobal('fetch', vi.fn(async () => new Response(yaml.dump({
            proxies: [
                { name: '日本 Airport-VLESS', type: 'vless', server: 'vless.example.com', port: 443, uuid: '11111111-1111-4111-8111-111111111111', tls: true }
            ]
        }))));

        const embeddedBase64 = encodeBase64(makeUri('hy2', `test-only@${hostDemo}:443#香港 B64-Hy2`));
        const mixedInput = [
            remoteA,
            embeddedBase64,
            makeUri('socks5', `u1:p1@${hostDemo}:1080#美国 Manual-SOCKS5`),
            buildSsrLink({ remarks: '台湾 Manual-SSR' }),
            makeUri('wireguard', `priv1@${hostDemo}:51820?publicKey=pub1&address=10.0.0.5/32#新加坡 Manual-WG`),
            `- { name: "韩国 Flow-YAML", type: socks5, server: ${hostDemo}, port: 1081, username: u2, password: p2 }`,
            `{"tag":"德国 JSON-HTTP","type":"http","server":"${hostDemo}","server_port":8080,"username":"u3","password":"p3"}`,
            `英国 Surge-SS = ss, ${hostDemo}, 8388, encrypt-method=aes-256-gcm, password=ss-pass`
        ].join('\n');

        const expectedOriginalNames = [
            '日本 Airport-VLESS',
            '香港 B64-Hy2',
            '美国 Manual-SOCKS5',
            '台湾 Manual-SSR',
            '新加坡 Manual-WG',
            '韩国 Flow-YAML',
            '德国 JSON-HTTP',
            '英国 Surge-SS'
        ];

        const app = createApp({ kv: new MemoryKVAdapter() });

        const clashRes = await app.request(endpointUrl('/clash', { config: mixedInput, expand_providers: 'true' }));
        expect(clashRes.status).toBe(200);
        const clashConfig = yaml.load(await clashRes.text());
        expect(clashConfig['proxy-providers']).toBeUndefined();
        expect(clashConfig.proxies.map(p => p.name)).toEqual(expectedOriginalNames);
        expect(clashConfig.proxies.map(p => p.type)).toEqual([
            'vless', 'hysteria2', 'socks5', 'ssr', 'wireguard', 'socks5', 'http', 'ss'
        ]);

        const sbRes = await app.request(endpointUrl('/singbox', { config: mixedInput }));
        expect(sbRes.status).toBe(200);
        const sbConfig = await sbRes.json();
        const sbNodes = sbConfig.outbounds.filter(o => o.server);
        expect(sbNodes).toHaveLength(7);
        expect(sbNodes.map(o => o.tag)).toEqual(expectedOriginalNames.filter(n => n !== '台湾 Manual-SSR'));

        const surgeRes = await app.request(endpointUrl('/surge', { config: mixedInput }));
        expect(surgeRes.status).toBe(200);
        const surgeText = await surgeRes.text();
        expect(surgeText).toContain(`美国 Manual-SOCKS5 = socks5, ${hostDemo}, 1080, u1, p1`);
        expect(surgeText).toContain(`德国 JSON-HTTP = http, ${hostDemo}, 8080, u3, p3`);
        expect(surgeText).toContain(`英国 Surge-SS = ss, ${hostDemo}, 8388`);

        const xrayRes = await app.request(endpointUrl('/xray', { config: mixedInput }));
        expect(xrayRes.status).toBe(200);
        const decodedXray = decodeBase64(await xrayRes.text());
        const xraySchemes = decodedXray.split('\n').filter(Boolean).map(l => l.split(sep)[0]);
        expect(xraySchemes).toEqual([
            'vless', 'hy2', 'socks5', 'ssr', 'wireguard', 'socks5', 'http-proxy', 'ss'
        ]);

        // Inline Clash mode preserves original node names without synthetic prefixes
        const inlineProfile = await buildClashProfile(mixedInput, 'inline');
        expect(inlineProfile.nodeCount).toBe(8);
        expect(inlineProfile.config.proxies.map(p => p.name)).toEqual(expectedOriginalNames);
    });

    it('covers all 13 protocols and heterogeneous formats in fillDemoNodes() and preserves every original name', async () => {
        const fakeWindow = { APP_TRANSLATIONS: {}, PREDEFINED_RULE_SETS: {} };
        const run = new Function('window', '(' + formLogicFn.toString() + ')(); return window.formData();');
        const form = run(fakeWindow);
        form.fillDemoNodes();

        const preview = await buildNodePreview(form.input, { mode: 'standard' });
        expect(preview.nodeCount).toBe(17);
        expect(Object.keys(preview.protocolCounts).sort()).toEqual([
            'AnyTLS', 'HTTP', 'Hysteria', 'Hysteria2', 'SOCKS5', 'SS', 'SSR',
            'Snell', 'TUIC', 'Trojan', 'VLESS', 'VMess', 'WireGuard'
        ].sort());

        const inlineProfile = await buildClashProfile(form.input, 'inline');
        expect(inlineProfile.nodeCount).toBe(17);
        expect(inlineProfile.config.proxies.map(p => p.name)).toEqual([
            '🇯🇵 东京 DMIT-VLESS-Reality',
            '🇺🇸 洛杉矶 GIA-VMess-WS',
            '🇸🇬 新加坡 BGP-Hysteria2',
            '🇰🇷 首尔 KT-Hysteria1',
            '🇭🇰 香港 HKT-Trojan-gRPC',
            '🇹🇼 台北 HiNet-SS2022',
            '🇯🇵 大阪 IIJ-SSR',
            '🇩🇪 法兰克福 TUIC-v5',
            '🇬🇧 伦敦 AnyTLS',
            '🇺🇸 硅谷 家宽-SOCKS5',
            '🇯🇵 品川 家宽-HTTPS',
            '🇳🇱 阿姆斯特丹 WireGuard',
            '🇫🇷 巴黎 Base64块-Hy2',
            '🇨🇦 多伦多 Base64块-Trojan',
            '🇭🇰 香港 内联YAML-Snell',
            '🇦🇺 悉尼 内联JSON-SOCKS5',
            '🇮🇳 孟买 内联Surge-Trojan'
        ]);
    });

    it('protects POST /api/preview in private mode and redacts credentials', async () => {
        const password = 'synthetic-admin-password';
        const auth = `Basic ${btoa(`admin:${password}`)}`;
        const app = createApp({
            kv: new MemoryKVAdapter(),
            config: { privateMode: true, adminPassword: password }
        });

        const previewEndpoint = endpointUrl('/api/preview');
        const unauth = await app.request(previewEndpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Origin: origin },
            body: JSON.stringify({ config: makeUri('hy2', `test-only@${hostDemo}:443#日本 JP`) })
        });
        expect(unauth.status).toBe(401);

        const authed = await app.request(previewEndpoint, {
            method: 'POST',
            headers: {
                Authorization: auth,
                'Content-Type': 'application/json',
                Origin: origin
            },
            body: JSON.stringify({
                config: [
                    makeUri('hy2', `test-only@${hostDemo}:443#日本 JP`),
                    makeUri('socks5', `private-user:private-pass@${hostDemo}:1080#香港 HK`)
                ].join('\n'),
                mode: 'standard'
            })
        });
        expect(authed.status).toBe(200);
        const body = await authed.json();
        expect(body.nodeCount).toBe(2);
        expect(body.protocolCounts).toEqual({ Hysteria2: 1, SOCKS5: 1 });
        const serialized = JSON.stringify(body);
        expect(serialized).not.toContain('test-only');
        expect(serialized).not.toContain('private-pass');
        expect(serialized).not.toContain(hostDemo);
    });

    it('softly skips corrupted records and deduplicates cross-format identical endpoints across Clash, Sing-Box, Surge, Xray, and Preview', async () => {
        const sharedUuid = '22222222-2222-4222-8222-222222222222';
        const mixedWithDupesAndDirty = [
            // Healthy VLESS URI (first appearance -> its name must win)
            makeUri('vless', `${sharedUuid}@vless.example.com:443?encryption=none&security=tls&sni=vless.example.com#🇯🇵 首发VLESS`),
            // Duplicate of the same VLESS node written as inline Clash YAML
            `- { name: "日本 重复YAML-VLESS", type: vless, server: vless.example.com, port: 443, uuid: "${sharedUuid}", tls: true, servername: vless.example.com }`,
            // Healthy Trojan URI
            makeUri('trojan', `trojan-pass@trojan.example.com:443?sni=trojan.example.com#🇸🇬 首发Trojan`),
            // Duplicate of the same Trojan node written as Surge line
            '新加坡 重复Surge-Trojan = trojan, trojan.example.com, 443, password=trojan-pass, sni=trojan.example.com',
            // Dirty/corrupted records: missing VLESS uuid & out-of-range port
            `- { name: "损坏节点-无UUID", type: vless, server: broken.example.com, port: 443 }`,
            `{"tag":"损坏节点-非法端口","type":"trojan","server":"broken.example.com","server_port":99999,"password":"x"}`
        ].join('\n');

        const preview = await buildNodePreview(mixedWithDupesAndDirty, { mode: 'standard' });
        expect(preview.nodeCount).toBe(2);
        expect(preview.dedupedCount).toBe(2);
        expect(preview.nodes.map(n => n.name)).toEqual(['🇯🇵 首发VLESS', '🇸🇬 首发Trojan']);
        expect(preview.warnings.some(w => w.includes('跳过 2 个'))).toBe(true);
        expect(preview.warnings.some(w => w.includes('去重 2 个'))).toBe(true);

        const app = createApp({ kv: new MemoryKVAdapter() });

        const clashRes = await app.request(endpointUrl('/clash', { config: mixedWithDupesAndDirty }));
        expect(clashRes.status).toBe(200);
        const clashDoc = yaml.load(await clashRes.text());
        expect(clashDoc.proxies.map(p => p.name)).toEqual(['🇯🇵 首发VLESS', '🇸🇬 首发Trojan']);

        const sbRes = await app.request(endpointUrl('/singbox', { config: mixedWithDupesAndDirty }));
        expect(sbRes.status).toBe(200);
        const sbDoc = await sbRes.json();
        expect(sbDoc.outbounds.filter(o => o.server).map(o => o.tag)).toEqual(['🇯🇵 首发VLESS', '🇸🇬 首发Trojan']);

        const surgeRes = await app.request(endpointUrl('/surge', { config: mixedWithDupesAndDirty }));
        expect(surgeRes.status).toBe(200);
        const surgeText = await surgeRes.text();
        expect(surgeText).toContain('🇸🇬 首发Trojan = trojan, trojan.example.com, 443');
        expect(surgeText).not.toContain('新加坡 重复Surge-Trojan');
        expect(surgeText).not.toContain('损坏节点');

        const xrayRes = await app.request(endpointUrl('/xray', { config: mixedWithDupesAndDirty }));
        expect(xrayRes.status).toBe(200);
        const xrayLines = decodeBase64(await xrayRes.text()).split('\n').filter(Boolean);
        expect(xrayLines).toHaveLength(2);
    });

    it('diagnoses dead/expired remote subscriptions and broken manual nodes with exact line ranges for precision removal', async () => {
        const deadSub = `${remoteA}-dead?token=secret-dead`;
        const expiredSub = `${remoteA}-expired?token=secret-exp`;
        const healthySub = `${remoteA}-ok?token=secret-ok`;

        vi.stubGlobal('fetch', vi.fn(async (reqOrUrl) => {
            const urlStr = typeof reqOrUrl === 'string' ? reqOrUrl : reqOrUrl.url;
            if (urlStr.includes('-dead')) {
                return new Response('Not Found', { status: 404 });
            }
            if (urlStr.includes('-expired')) {
                return new Response(yaml.dump({
                    proxies: [
                        { name: '套餐已到期请续费', type: 'ss', server: hostDemo, port: 443, cipher: 'aes-256-gcm', password: 'p' }
                    ]
                }));
            }
            return new Response(yaml.dump({
                proxies: [
                    { name: '🇯🇵 东京主力', type: 'hysteria2', server: hostDemo, port: 8443, password: 'ok' }
                ]
            }));
        }));

        const goodManual = makeUri('socks5', `u1:p1@${hostDemo}:1080#🇺🇸 手工家宽`);
        const badManual = `- { name: "损坏手工节点", type: vless, server: ${hostDemo}, port: 443 }`;
        const input = [deadSub, expiredSub, healthySub, goodManual, badManual].join('\n');

        const inlinePreview = await buildNodePreview(input, { mode: 'inline' });
        expect(inlinePreview.sources.map(s => ({ index: s.index, status: s.status, startLine: s.startLine }))).toEqual([
            { index: 1, status: 'failed', startLine: 1 },
            { index: 2, status: 'info_only', startLine: 2 },
            { index: 3, status: 'ok', startLine: 3 },
            { index: 4, status: 'ok', startLine: 4 },
            { index: 5, status: 'failed', startLine: 5 }
        ]);
        expect(JSON.stringify(inlinePreview)).not.toContain('secret-');
        expect(JSON.stringify(inlinePreview)).not.toContain(hostDemo);

        const fakeWindow = { APP_TRANSLATIONS: {}, PREDEFINED_RULE_SETS: {} };
        const run = new Function('window', '(' + formLogicFn.toString() + ')(); return window.formData();');
        const form = run(fakeWindow);
        form.input = input;
        form.previewData = inlinePreview;

        expect(form.getRemovableProblemSources(true)).toHaveLength(3);
        form.removeProblemSources(true);
        expect(form.input).toBe([healthySub, goodManual].join('\n'));
    });
});
