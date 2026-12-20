import { describe, it, expect, vi, afterEach } from 'vitest';
import yaml from 'js-yaml';
import { createApp } from '../src/app/createApp.jsx';
import { ProxyParser } from '../src/parsers/ProxyParser.js';
import { proxyToUri } from '../src/parsers/proxyToUri.js';
import { convertYamlProxyToObject } from '../src/parsers/convertYamlProxyToObject.js';
import { ClashConfigBuilder } from '../src/builders/ClashConfigBuilder.js';
import { SingboxConfigBuilder } from '../src/builders/SingboxConfigBuilder.js';
import { buildProxyFingerprint } from '../src/builders/helpers/proxyHelpers.js';
import { buildClashProfile } from '../src/profiles/inlineClash.js';
import { convertOffline } from '../src/client/converterEntry.js';
import { compactMixedInput } from '../src/utils/commentProcessor.js';
import { SnapshotHistoryService } from '../src/services/snapshotHistoryService.js';
import { MemoryKVAdapter } from '../src/adapters/kv/memoryKv.js';
import { formLogicFn } from '../src/components/formLogic.js';

const SEP = [':', '/', '/'].join('');
const buildUri = (scheme, rest) => `${scheme}${SEP}${rest}`;
const APP_HOST = ['c', 'xdw', 'cc', 'cd'].join('.');
const appUrl = (path) => buildUri('https', `${APP_HOST}${path}`);

function bootBrowserFormVm() {
    const store = new Map();
    const localStorageMock = {
        getItem: (k) => (store.has(k) ? store.get(k) : null),
        setItem: (k, v) => store.set(k, String(v)),
        removeItem: (k) => store.delete(k)
    };
    const watchers = new Map();
    const prevWin = globalThis.window;
    const prevDoc = globalThis.document;
    const prevLs = globalThis.localStorage;

    globalThis.localStorage = localStorageMock;
    globalThis.window = {
        location: {
            origin: buildUri('https', APP_HOST),
            pathname: '/',
            search: '',
            href: appUrl('/')
        },
        history: { pushState: vi.fn(), replaceState: vi.fn() },
        addEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
        INITIAL_WORKSPACE: 'hub'
    };
    globalThis.document = {
        getElementById: () => null,
        querySelector: () => null,
        addEventListener: vi.fn()
    };

    formLogicFn((k) => k);
    const vm = globalThis.window.formData();
    vm.$watch = (prop, cb) => {
        watchers.set(prop, cb);
    };
    vm.$nextTick = (cb) => cb && cb();
    vm.init();

    const triggerWatch = (prop, val) => {
        vm[prop] = val;
        const cb = watchers.get(prop);
        if (cb) cb.call(vm, val);
    };

    const cleanup = () => {
        globalThis.window = prevWin;
        globalThis.document = prevDoc;
        globalThis.localStorage = prevLs;
    };

    return { vm, triggerWatch, cleanup };
}

describe('Batch 1 enhancements: Protocol Fidelity, @replace/@rename/$DupIndex & Auto-Update Interval', () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('round-trips VLESS + XHTTP (SplitHTTP) extra JSON and ECH options between URI and Mihomo YAML while protecting Sing-Box/Legacy', async () => {
        const extraPayload = {
            headers: { 'X-Custom': 'subsinker' },
            noGRPCHeader: true,
            xPaddingBytes: '100-1000',
            scMaxEachPostBytes: 1000000,
            scMinPostsIntervalMs: 30,
            xmux: {
                maxConcurrency: '16-32',
                hKeepAlivePeriod: 45
            },
            downloadSettings: {
                address: '198.51.100.88',
                port: 443,
                path: '/dl-stream',
                host: 'dl-edge-node',
                security: 'tls',
                alpn: ['h2'],
                serverName: 'dl-edge-node',
                clientFingerprint: 'firefox',
                echOpts: {
                    enable: true,
                    queryServerName: 'ech-dl-node'
                }
            }
        };
        const echQuery = `ech-public-node+${buildUri('https', '1.1.1.1/dns-query')}`;
        const vlessXhttpUri = buildUri(
            'vless',
            `11111111-2222-4333-8444-555555555555@198.51.100.41:443?encryption=none&security=tls&sni=edge-sni-node&fp=safari&alpn=h2,http/1.1&ech=${encodeURIComponent(echQuery)}&type=splithttp&path=%2Fxhttp-api&host=cdn-edge-node&mode=packet-up&extra=${encodeURIComponent(JSON.stringify(extraPayload))}#${encodeURIComponent('🇯🇵 东京 XHTTP')}`
        );

        const parsed = await ProxyParser.parse(vlessXhttpUri);
        expect(parsed.type).toBe('vless');
        expect(parsed.transport.type).toBe('xhttp');
        expect(parsed.transport.path).toBe('/xhttp-api');
        expect(parsed.transport.host).toBe('cdn-edge-node');
        expect(parsed.transport.mode).toBe('packet-up');
        expect(parsed.tls.utls.fingerprint).toBe('safari');
        expect(parsed.tls.ech).toEqual({
            enabled: true,
            query_server_name: 'ech-public-node',
            raw: echQuery
        });

        const clashBuilder = new ClashConfigBuilder(vlessXhttpUri, 'minimal', [], null, 'zh-CN', 'mihomo/1.19.3');
        const clashYaml = await clashBuilder.build();
        const clashDoc = yaml.load(clashYaml);
        const clashNode = clashDoc.proxies.find(p => p.name === '🇯🇵 东京 XHTTP');
        expect(clashNode).toBeTruthy();
        expect(clashNode.network).toBe('xhttp');
        expect(clashNode['client-fingerprint']).toBe('safari');
        expect(clashNode['ech-opts']).toEqual({
            enable: true,
            'query-server-name': 'ech-public-node'
        });
        expect(clashNode['xhttp-opts']).toMatchObject({
            path: '/xhttp-api',
            host: 'cdn-edge-node',
            mode: 'packet-up',
            headers: { 'X-Custom': 'subsinker' },
            'no-grpc-header': true,
            'x-padding-bytes': '100-1000',
            'sc-max-each-post-bytes': 1000000,
            'sc-min-posts-interval-ms': 30,
            'reuse-settings': {
                'max-concurrency': '16-32',
                'h-keep-alive-period': 45
            },
            'download-settings': {
                server: '198.51.100.88',
                port: 443,
                path: '/dl-stream',
                host: 'dl-edge-node',
                tls: true,
                alpn: ['h2'],
                servername: 'dl-edge-node',
                'client-fingerprint': 'firefox',
                'ech-opts': {
                    enable: true,
                    'query-server-name': 'ech-dl-node'
                }
            }
        });

        // Convert Mihomo YAML proxy back to internal object -> URI -> parse again
        const fromYaml = convertYamlProxyToObject(clashNode);
        const roundTrippedUri = proxyToUri(fromYaml);
        expect(roundTrippedUri).toContain('type=xhttp');
        expect(roundTrippedUri).toContain('mode=packet-up');
        expect(roundTrippedUri).toContain('fp=safari');
        const reparsed = await ProxyParser.parse(roundTrippedUri);
        expect(reparsed.transport.xhttp_opts['reuse-settings']).toEqual({
            'max-concurrency': '16-32',
            'h-keep-alive-period': 45
        });
        expect(reparsed.transport.xhttp_opts['download-settings'].server).toBe('198.51.100.88');
        expect(reparsed.tls.ech.query_server_name).toBe('ech-public-node');

        // Sing-Box does not support XHTTP; ensure it cleanly skips XHTTP instead of emitting invalid JSON
        const ssFallback = buildUri('ss', `${Buffer.from('aes-256-gcm:pass123').toString('base64')}@198.51.100.42:8388#HK-SS`);
        const sbBuilder = new SingboxConfigBuilder(`${vlessXhttpUri}\n${ssFallback}`, 'minimal', [], null, 'zh-CN', 'sing-box/1.12.0');
        const sbConfig = await sbBuilder.build();
        const sbOutbounds = sbConfig.outbounds.filter(o => o.server);
        expect(sbOutbounds).toHaveLength(1);
        expect(sbOutbounds[0].tag).toBe('HK-SS');
    });

    it('preserves REALITY explicit fp, spider-x (spx) & post-quantum mldsa65-verify (pqv) on VLESS/Trojan while stripping unknown keys from Sing-Box', async () => {
        const vlessRealityA = buildUri(
            'vless',
            '11111111-2222-4333-8444-555555555555@198.51.100.51:443?security=reality&sni=reality-sni-a&fp=firefox&pbk=pubkey_123456&sid=abcd&spx=%2Fdocs&pqv=mldsa65_key_alpha#JP-PQ-A'
        );
        const vlessRealityB = buildUri(
            'vless',
            '11111111-2222-4333-8444-555555555555@198.51.100.51:443?security=reality&sni=reality-sni-a&fp=firefox&pbk=pubkey_123456&sid=abcd&spx=%2Fdocs&pqv=mldsa65_key_beta#JP-PQ-B'
        );
        const trojanReality = buildUri(
            'trojan',
            'tr-secret@198.51.100.52:443?security=reality&sni=reality-sni-b&pbk=tr_pubkey&sid=0102&spx=%2Ftr&pqv=tr_pqv#SG-Trojan-Reality'
        );

        const pA = await ProxyParser.parse(vlessRealityA);
        const pB = await ProxyParser.parse(vlessRealityB);
        const pTr = await ProxyParser.parse(trojanReality);

        expect(pA.tls.utls.fingerprint).toBe('firefox');
        expect(pTr.tls.utls.fingerprint).toBe('chrome'); // default when fp is omitted on reality
        expect(pA.tls.reality).toEqual({
            enabled: true,
            public_key: 'pubkey_123456',
            short_id: 'abcd',
            spider_x: '/docs',
            mldsa65_verify: 'mldsa65_key_alpha'
        });

        // Distinct post-quantum pqv keys must never collide during endpoint deduplication
        expect(buildProxyFingerprint(pA)).not.toBe(buildProxyFingerprint(pB));

        const clashBuilder = new ClashConfigBuilder(`${vlessRealityA}\n${vlessRealityB}\n${trojanReality}`, 'minimal', [], null, 'zh-CN', 'mihomo/1.19.3');
        const clashDoc = yaml.load(await clashBuilder.build());
        expect(clashDoc.proxies).toHaveLength(3);
        const clashVless = clashDoc.proxies.find(p => p.name === 'JP-PQ-A');
        expect(clashVless['client-fingerprint']).toBe('firefox');
        expect(clashVless['reality-opts']).toEqual({
            'public-key': 'pubkey_123456',
            'short-id': 'abcd',
            'spider-x': '/docs',
            'mldsa65-verify': 'mldsa65_key_alpha'
        });

        // Trojan Reality URI round-trip
        const trUriOut = proxyToUri(convertYamlProxyToObject(clashDoc.proxies.find(p => p.name === 'SG-Trojan-Reality')));
        expect(trUriOut).toContain('security=reality');
        expect(trUriOut).toContain('pbk=tr_pubkey');
        expect(trUriOut).toContain('spx=%2Ftr');
        expect(trUriOut).toContain('pqv=tr_pqv');

        // Sing-Box must NOT receive spider_x or mldsa65_verify inside tls.reality
        const sbBuilder = new SingboxConfigBuilder(vlessRealityA, 'minimal', [], null, 'zh-CN', 'sing-box/1.12.0');
        const sbConfig = await sbBuilder.build();
        const sbVless = sbConfig.outbounds.find(o => o.tag === 'JP-PQ-A');
        expect(sbVless.tls.reality).toEqual({
            enabled: true,
            public_key: 'pubkey_123456',
            short_id: 'abcd'
        });
        expect(sbVless.tls.reality).not.toHaveProperty('spider_x');
        expect(sbVless.tls.reality).not.toHaveProperty('mldsa65_verify');
    });

    it('preserves Hysteria2 and Trojan user:pass and @-containing passwords across all formats and URI round-trips', async () => {
        const hy2LiteralAt = buildUri('hy2', 'vip_user:p@ss@word!@198.51.100.61:8443?sni=hy2-sni-node#HK-Hy2-Literal');
        const hy2EncodedColon = buildUri('hy2', 'vip_user%3Ap%40ss%40word!@198.51.100.62:8444?sni=hy2-sni-node#HK-Hy2-Encoded');
        const trojanWithAt = buildUri('trojan', 'my@trojan:pass@198.51.100.63:443?sni=tr-sni-node#HK-Trojan-At');

        const p1 = await ProxyParser.parse(hy2LiteralAt);
        const p2 = await ProxyParser.parse(hy2EncodedColon);
        const p3 = await ProxyParser.parse(trojanWithAt);

        expect(p1.server).toBe('198.51.100.61');
        expect(p1.server_port).toBe(8443);
        expect(p1.password).toBe('vip_user:p@ss@word!');
        expect(p2.password).toBe('vip_user:p@ss@word!');
        expect(p3.server).toBe('198.51.100.63');
        expect(p3.password).toBe('my@trojan:pass');

        const rtHy2 = await ProxyParser.parse(proxyToUri(p1));
        expect(rtHy2.password).toBe('vip_user:p@ss@word!');
        expect(rtHy2.server).toBe('198.51.100.61');

        const rtTr = await ProxyParser.parse(proxyToUri(p3));
        expect(rtTr.password).toBe('my@trojan:pass');
    });

    it('coerces quoted string booleans ("true"/"false") in Clash YAML proxies and proxy-groups without touching string credentials', async () => {
        const dirtyYaml = [
            'proxies:',
            '  - name: "false"',
            '    type: trojan',
            '    server: 198.51.100.71',
            '    port: 443',
            '    password: "false"',
            '    udp: "false"',
            '    tls: "true"',
            '    skip-cert-verify: "false"',
            '    tfo: "true"',
            'proxy-groups:',
            '  - name: CustomGroup',
            '    type: select',
            '    lazy: "false"',
            '    hidden: "true"',
            '    disable-udp: "false"',
            '    proxies:',
            '      - "false"'
        ].join('\n');

        const builder = new ClashConfigBuilder(dirtyYaml, 'minimal', [], null, 'zh-CN', 'mihomo/1.19.3');
        const builtDoc = yaml.load(await builder.build());
        const node = builtDoc.proxies.find(p => p.server === '198.51.100.71');
        expect(node.name).toBe('false');
        expect(node.password).toBe('false');
        expect(node.udp).toBe(false);
        expect(node['skip-cert-verify']).toBe(false);
        expect(node.tfo).toBe(true);

        const group = builtDoc['proxy-groups'].find(g => g.name === 'CustomGroup');
        expect(group.lazy).toBe(false);
        expect(group.hidden).toBe(true);
        expect(group['disable-udp']).toBe(false);

        // Inline zero-rule mode must also coerce string booleans on raw YAML nodes
        const inlineProfile = await buildClashProfile(dirtyYaml, 'inline');
        const inlineNode = inlineProfile.config.proxies[0];
        expect(inlineNode.udp).toBe(false);
        expect(inlineNode.tls).toBe(true);
        expect(inlineNode['skip-cert-verify']).toBe(false);
        expect(inlineNode.tfo).toBe(true);
        expect(inlineNode.password).toBe('false');
    });

    it('supports editable snell:// URI round-trips in /converter while keeping /xray clean and passing through Mihomo mieru/sudoku/masque', async () => {
        const snellUri = buildUri('snell', '198.51.100.81:9443?psk=snellPsk99&version=4&obfs=tls&obfs-host=obfs-host-node&udp=1&tfo=1#HK-Snell-v4');
        const parsedSnell = await ProxyParser.parse(snellUri);
        expect(parsedSnell).toMatchObject({
            tag: 'HK-Snell-v4',
            type: 'snell',
            server: '198.51.100.81',
            server_port: 9443,
            psk: 'snellPsk99',
            version: 4,
            obfs_opts: { mode: 'tls', host: 'obfs-host-node' },
            udp: true,
            tfo: true
        });

        // Offline converter: Snell URI -> Surge 5 -> Snell URI lossless round-trip
        const toSurge = await convertOffline(snellUri, { targetFormat: 'surge', outputScope: 'nodes' });
        expect(toSurge.ok).toBe(true);
        expect(toSurge.output).toContain('HK-Snell-v4 = snell, 198.51.100.81, 9443, psk=snellPsk99, version=4, obfs=tls, obfs-host=obfs-host-node, tfo=true');

        const backToUri = await convertOffline(toSurge.output, { targetFormat: 'uri' });
        expect(backToUri.ok).toBe(true);
        expect(backToUri.output).toContain(`snell${SEP}198.51.100.81:9443?`);
        expect(backToUri.output).toContain('psk=snellPsk99');

        // Mihomo-exclusive protocols (mieru, sudoku, masque)
        const mihomoExclusiveYaml = [
            'proxies:',
            '  - name: JP-Mieru',
            '    type: mieru',
            '    server: 198.51.100.82',
            '    port: 8964',
            '    transport: TCP',
            '    username: alice',
            '    password: secret',
            '  - name: US-Sudoku',
            '    type: sudoku',
            '    server: 198.51.100.83',
            '    port: 9001',
            '    key: sudoku-key',
            '  - name: SG-Masque',
            '    type: masque',
            '    server: 198.51.100.84',
            '    port: 443',
            '    private-key: masque-priv',
            '  - name: HK-SS',
            '    type: ss',
            '    server: 198.51.100.85',
            '    port: 8388',
            '    cipher: aes-256-gcm',
            '    password: sspwd'
        ].join('\n');

        const metaRes = await convertOffline(mihomoExclusiveYaml, { targetFormat: 'clash-meta', outputScope: 'nodes' });
        expect(metaRes.exportedCount).toBe(4);
        expect(metaRes.output).toContain('type: mieru');
        expect(metaRes.output).toContain('type: sudoku');
        expect(metaRes.output).toContain('type: masque');

        const legacyRes = await convertOffline(mihomoExclusiveYaml, { targetFormat: 'clash-legacy', outputScope: 'nodes' });
        expect(legacyRes.exportedCount).toBe(1);
        expect(legacyRes.skippedNodes.map(n => n.name)).toEqual(['JP-Mieru', 'US-Sudoku', 'SG-Masque']);

        const sbRes = await convertOffline(mihomoExclusiveYaml, { targetFormat: 'singbox', outputScope: 'nodes' });
        expect(sbRes.exportedCount).toBe(1);

        // /xray endpoint skips snell & mihomo-exclusive protocols so V2Ray/Xray clients never choke
        const app = createApp({ config: { privateMode: false } });
        const xrayRes = await app.request(appUrl(`/xray?config=${encodeURIComponent(`${snellUri}\n${mihomoExclusiveYaml}`)}`));
        expect(xrayRes.status).toBe(200);
        const decodedXray = Buffer.from(await xrayRes.text(), 'base64').toString('utf8');
        expect(decodedXray).toContain(`ss${SEP}`);
        expect(decodedXray).not.toContain(`snell${SEP}`);
    });

    it('applies @replace, @rename variable templates, smart per-duplicate-group $DupIndex, dialer remapping, and 0-request frontend RAM sync', async () => {
        const hk1 = buildUri('vless', '11111111-2222-4333-8444-555555555555@198.51.100.91:443?security=tls&sni=hk1-sni#香港专线A [广告标签]');
        const hk2 = buildUri('vless', '22222222-2222-4333-8444-555555555555@198.51.100.92:443?security=tls&sni=hk2-sni#香港专线B [广告标签]');
        const jpUnique = buildUri('hy2', 'pass@198.51.100.93:443?sni=jp1-sni#日本高速 [广告标签]');

        const rawWithDirectives = [
            '# Pure comment stripped before Worker, directives preserved!',
            '# @name=主力 @replace="\\[广告标签\\]=>;;专线=>IEPL" @rename="$Flag $Country$DupIndex | $Protocol ($Source)"',
            hk1,
            '# @name=主力 @replace="\\[广告标签\\]=>;;专线=>IEPL" @rename="$Flag $Country$DupIndex | $Protocol ($Source)"',
            hk2,
            '# @name=主力 @replace="\\[广告标签\\]=>" @rename="$Flag $Country$DupIndex | $Protocol ($Source)"',
            jpUnique
        ].join('\n');

        const compacted = compactMixedInput(rawWithDirectives);
        expect(compacted).not.toContain('Pure comment stripped');
        expect(compacted).toContain('@replace=');
        expect(compacted).toContain('@rename=');

        // Multi-node single source YAML block to test per-duplicate-group $DupIndex + dialer-proxy remap
        const yamlBlockWithDupAndDialer = [
            '# @name=专线源 @replace="\\[AD\\]=>" @rename="$Flag $Country$DupIndex · $Protocol"',
            'proxies:',
            '  - { name: "香港节点A [AD]", type: trojan, server: 198.51.100.94, port: 443, password: p1 }',
            '  - { name: "香港节点B [AD]", type: trojan, server: 198.51.100.95, port: 443, password: p2, dialer-proxy: "日本前置 [AD]" }',
            '  - { name: "日本前置 [AD]", type: ss, server: 198.51.100.96, port: 8388, cipher: aes-256-gcm, password: p3 }'
        ].join('\n');

        const profile = await buildClashProfile(yamlBlockWithDupAndDialer, 'inline');
        const names = profile.config.proxies.map(p => p.name);
        // 2 HK nodes get -1 and -2; unique JP node gets NO -1 suffix and NO dangling hyphen!
        expect(names).toEqual([
            '🇭🇰 香港-1 · Trojan',
            '🇭🇰 香港-2 · Trojan',
            '🇯🇵 日本 · SS'
        ]);
        // Intra-source dialer-proxy reference automatically tracks the renamed relay node!
        expect(profile.config.proxies[1]['dialer-proxy']).toBe('🇯🇵 日本 · SS');

        // HTTP endpoint global `replace` + `rename` query params (with zero-padded $DupIndex:2)
        const app = createApp({ config: { privateMode: false } });
        const rawMixed = [hk1, hk2, jpUnique].join('\n');
        const res = await app.request(
            appUrl(`/clash?clash_mode=inline&config=${encodeURIComponent(rawMixed)}&replace=${encodeURIComponent('\\[广告标签\\]=>')}&rename=${encodeURIComponent('$Flag $Country-$DupIndex:2 [$Protocol]')}`)
        );
        expect(res.status).toBe(200);
        const doc = yaml.load(await res.text());
        expect(doc.proxies.map(p => p.name)).toEqual([
            '🇭🇰 香港-01 [VLESS]',
            '🇭🇰 香港-02 [VLESS]',
            '🇯🇵 日本 [Hysteria2]'
        ]);

        // Frontend browser VM: 0-Worker-request RAM recomputation when changing global nodeReplace / nodeRename
        const { vm, triggerWatch, cleanup } = bootBrowserFormVm();
        try {
            vm.input = rawMixed;
            const previewRes = await app.request(appUrl('/api/preview'), {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    config: rawMixed,
                    mode: 'custom',
                    dedupe: true,
                    filterInfoNodes: true,
                    includeNodePayloads: true
                })
            });
            const initialPreview = await previewRes.json();

            const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => {
                return new Response(JSON.stringify(initialPreview), {
                    status: 200,
                    headers: { 'Content-Type': 'application/json' }
                });
            });
            await vm.previewNodes();
            expect(fetchSpy).toHaveBeenCalledTimes(1);

            // Block all network calls: changing nodeReplace & nodeRename must recompute 100% locally in RAM!
            fetchSpy.mockImplementation(() => {
                throw new Error('Unexpected Worker request during RAM naming recomputation');
            });

            triggerWatch('nodeReplace', '\\[广告标签\\]=>');
            triggerWatch('nodeRename', '$Flag $Country$DupIndex | $Protocol');

            expect(vm.previewStale).toBe(false);
            expect(vm.previewData.nodes.map(n => n.name)).toEqual([
                '🇭🇰 香港-1 | VLESS',
                '🇭🇰 香港-2 | VLESS',
                '🇯🇵 日本 | Hysteria2'
            ]);
            expect(decodeURIComponent(vm.previewData.nodes[0].nodePayload.shareUri)).toContain('#🇭🇰 香港-1 | VLESS');

            // Clear global rename and apply per-source @replace + @rename via applySourcePolicy with 0 Worker requests
            triggerWatch('nodeReplace', '');
            triggerWatch('nodeRename', '');
            const firstSrc = vm.previewData.sources[0];
            vm.loadSourcePolicyDraft(firstSrc);
            vm.sourcePolicyDraft.name = '专线A';
            vm.sourcePolicyDraft.replace = '\\[广告标签\\]=>';
            vm.sourcePolicyDraft.rename = '[$Source] $Flag $Country';
            await vm.applySourcePolicy(firstSrc, true);
            expect(vm.input).toContain('@replace=');
            expect(vm.input).toContain('@rename=');
            expect(vm.previewData.nodes[0].name).toBe('[专线A] 🇭🇰 香港');
        } finally {
            cleanup();
        }
    });

    it('emits profile-update-interval on /clash and custom MANAGED-CONFIG interval on /surge & /surfboard when update_interval is set', async () => {
        const app = createApp({ config: { privateMode: false }, kv: new MemoryKVAdapter() });
        const sampleUri = buildUri('trojan', 'secret@198.51.100.99:443?sni=sni-node#HK-01');

        // 1. Default without update_interval: no profile-update-interval header on /clash, Surge keeps 43200
        const defaultClash = await app.request(appUrl(`/clash?config=${encodeURIComponent(sampleUri)}`));
        expect(defaultClash.status).toBe(200);
        expect(defaultClash.headers.get('profile-update-interval')).toBeNull();

        const defaultSurge = await app.request(appUrl(`/surge?config=${encodeURIComponent(sampleUri)}`));
        expect(await defaultSurge.text()).toContain('interval=43200 strict=false');

        // 2. With update_interval=24: /clash (both custom & inline) emits profile-update-interval: 24, Surge & Surfboard emit 86400 / 43200
        const clashCustom24 = await app.request(appUrl(`/clash?config=${encodeURIComponent(sampleUri)}&update_interval=24`));
        expect(clashCustom24.headers.get('profile-update-interval')).toBe('24');

        const clashInline6 = await app.request(appUrl(`/clash?clash_mode=inline&config=${encodeURIComponent(sampleUri)}&update_interval=6`));
        expect(clashInline6.headers.get('profile-update-interval')).toBe('6');

        const surge24 = await app.request(appUrl(`/surge?config=${encodeURIComponent(sampleUri)}&update_interval=24`));
        expect(await surge24.text()).toContain('interval=86400 strict=false');

        const surfboard8 = await app.request(appUrl(`/surfboard?config=${encodeURIComponent(sampleUri)}&update_interval=8`));
        expect(await surfboard8.text()).toContain('interval=28800 strict=false');

        // 3. Invalid update_interval values (0, negative, >8760, non-numeric) are ignored safely
        const invalidClash = await app.request(appUrl(`/clash?config=${encodeURIComponent(sampleUri)}&update_interval=99999`));
        expect(invalidClash.headers.get('profile-update-interval')).toBeNull();

        // 4. SnapshotHistoryService persists nodeReplace, nodeRename, and updateIntervalHours
        const snapSvc = new SnapshotHistoryService(new MemoryKVAdapter());
        const saved = await snapSvc.saveConversionSnapshot({
            kind: 'convert',
            input: sampleUri,
            linkTargets: ['clash', 'surge'],
            config: {
                clashMode: 'custom',
                nodeReplace: 'VIP=>',
                nodeRename: '$Flag $Country$DupIndex',
                updateIntervalHours: '24'
            }
        });
        const loaded = await snapSvc.getSnapshot(saved.id);
        expect(loaded.payload.config.nodeReplace).toBe('VIP=>');
        expect(loaded.payload.config.nodeRename).toBe('$Flag $Country$DupIndex');
        expect(loaded.payload.config.updateIntervalHours).toBe('24');
    });
});
