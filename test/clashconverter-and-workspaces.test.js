import { describe, it, expect, vi, afterEach } from 'vitest';
import yaml from 'js-yaml';
import { createApp } from '../src/app/createApp.jsx';
import { MemoryKVAdapter } from '../src/adapters/kv/memoryKv.js';
import { convertOffline, SubSinkerConverter } from '../src/client/converterEntry.js';
import {
    detectClientTargetFromUserAgent,
    isRecognizedProxyClientUa,
    isProtocolSupportedByTarget
} from '../src/utils/clientDetector.js';
import { formLogicFn } from '../src/components/formLogic.js';

const SEP = [':', '/', '/'].join('');
const buildUri = (scheme, rest) => `${scheme}${SEP}${rest}`;
const APP_HOST = ['c', 'xdw', 'cc', 'cd'].join('.');
const appUrl = (path) => buildUri('https', `${APP_HOST}${path}`);

const SAMPLE_MIXED_URIS = [
    buildUri(
        'vless',
        'b8f19c1a-4c32-4e7b-9d11-3a2b1c0d9e8f@198.51.100.11:443?encryption=none&flow=xtls-rprx-vision&security=reality&sni=cdn-node&fp=chrome&pbk=c29tZXB1YmxpY2tleXZhbHVlMTIzNDU2Nzg5MDEyMzQ&sid=6ba85179e30d4fc2&type=tcp#JP_Reality_01'
    ),
    buildUri(
        'hysteria2',
        'hy2-secret-2026@198.51.100.12:8443?sni=hk-hy2-node&insecure=0#HK_Hy2_01'
    ),
    buildUri(
        'tuic',
        '11111111-2222-4333-8444-555555555555:tuic-pass@198.51.100.13:8443?congestion_control=bbr&alpn=h3&sni=sg-tuic-node#SG_TUIC_01'
    ),
    buildUri(
        'trojan',
        'trojan-pass-01@198.51.100.14:443?security=tls&sni=tw-trojan-node&type=ws&path=%2Fws#TW_Trojan_01'
    ),
    buildUri(
        'ss',
        'YWVzLTI1Ni1nY206c3MtcGFzc3dvcmQtMDE@198.51.100.15:8388#US_SS_01'
    ),
    buildUri(
        'ssr',
        Buffer.from('198.51.100.16:8389:auth_aes128_md5:aes-256-cfb:tls1.2_ticket_auth:dGVzdHBhc3M/?obfsparam=b2Jmc2hvc3Q&protoparam=cHJvdG9wYXJhbQ&remarks=S1JfU1NSXzAx').toString('base64url')
    ),
    buildUri(
        'socks5',
        'user01:pass01@198.51.100.17:1080#DE_Socks5_01'
    )
].join('\n');

function createMemoryStorage() {
    const store = new Map();
    return {
        getItem: (k) => (store.has(k) ? store.get(k) : null),
        setItem: (k, v) => { store.set(k, String(v)); },
        removeItem: (k) => { store.delete(k); },
        clear: () => { store.clear(); }
    };
}

describe('Three-workspace architecture, extended client targets & 100% offline bidirectional converter', () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('renders /, /converter, and /rules SSR workspaces, protects them in privateMode, and serves /assets/subsinker-converter.js with ETag/304', async () => {
        const publicApp = createApp({ kv: new MemoryKVAdapter() });

        const hubRes = await publicApp.request(appUrl('/'));
        expect(hubRes.status).toBe(200);
        const hubHtml = await hubRes.text();
        expect(hubHtml).toContain('id="workspace-capsule-nav"');
        expect(hubHtml).toContain('id="converter-workspace"');
        expect(hubHtml).toContain('window.INITIAL_WORKSPACE = "hub"');
        expect((hubHtml.match(/type="submit"/g) || []).length).toBe(1);

        const convRes = await publicApp.request(appUrl('/converter'));
        expect(convRes.status).toBe(200);
        const convHtml = await convRes.text();
        expect(convHtml).toContain('window.INITIAL_WORKSPACE = "converter"');
        expect(convHtml).toContain("appData('converter')");
        expect(convHtml).toContain('max-w-7xl mx-auto');
        expect((convHtml.match(/h-\[440px\] sm:h-\[480px\] !resize-none/g) || []).length).toBe(2);
        expect(convHtml).toContain('overscroll-behavior: contain;');

        const rulesRes = await publicApp.request(appUrl('/rules'));
        expect(rulesRes.status).toBe(200);
        const rulesHtml = await rulesRes.text();
        expect(rulesHtml).toContain('window.INITIAL_WORKSPACE = "rules"');
        expect(rulesHtml).toContain("appData('rules')");

        const bundleRes = await publicApp.request(appUrl('/assets/subsinker-converter.js'));
        expect(bundleRes.status).toBe(200);
        expect(bundleRes.headers.get('cache-control')).toContain('max-age=3600');
        const etag = bundleRes.headers.get('etag');
        expect(etag).toBeTruthy();
        const bundleBody = await bundleRes.text();
        expect(bundleBody).toContain('SubSinkerConverter');

        const versionedBundleRes = await publicApp.request(appUrl(`/assets/subsinker-converter.js?v=${etag.replace(/"/g, '')}`));
        expect(versionedBundleRes.status).toBe(200);
        expect(versionedBundleRes.headers.get('cache-control')).toContain('immutable');

        const cachedRes = await publicApp.request(appUrl('/assets/subsinker-converter.js'), {
            headers: { 'If-None-Match': etag }
        });
        expect(cachedRes.status).toBe(304);

        const privateApp = createApp({
            kv: new MemoryKVAdapter(),
            config: { privateMode: true, adminPassword: 'strong-secret-password-2026' }
        });
        const unauthConv = await privateApp.request(appUrl('/converter'), {
            headers: { Accept: 'text/html' }
        });
        expect(unauthConv.status).toBe(401);
        const loginHtml = await unauthConv.text();
        expect(loginHtml).toContain('/auth/login');
    });

    it('converts multi-protocol inputs 100% offline (zero network calls) across all 9 targets with accurate kernel protocol filtering', async () => {
        const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(() => {
            throw new Error('Offline converter must never call fetch()');
        });

        // 1. Clash Meta (supports all 7 protocols in SAMPLE_MIXED_URIS)
        const metaRes = await convertOffline(SAMPLE_MIXED_URIS, { targetFormat: 'clash-meta', outputScope: 'full' });
        expect(metaRes.ok).toBe(true);
        expect(metaRes.totalParsed).toBe(7);
        expect(metaRes.exportedCount).toBe(7);
        expect(metaRes.skippedNodes).toHaveLength(0);
        const metaDoc = yaml.load(metaRes.output);
        expect(metaDoc.proxies).toHaveLength(7);

        // 2. Clash Legacy / Premium (strips VLESS+Reality, Hysteria2, TUIC; forces YAML rule-providers instead of .mrs)
        const legacyRes = await convertOffline(SAMPLE_MIXED_URIS, { targetFormat: 'clash-legacy', outputScope: 'full' });
        expect(legacyRes.ok).toBe(true);
        expect(legacyRes.exportedCount).toBe(4);
        expect(legacyRes.skippedNodes.map(s => s.protocol)).toEqual(
            expect.arrayContaining(['VLESS+Reality', 'HYSTERIA2', 'TUIC'])
        );
        expect(legacyRes.output).not.toContain('format: mrs');
        const legacyDoc = yaml.load(legacyRes.output);
        expect(legacyDoc.proxies.map(p => p.type)).toEqual(['trojan', 'ss', 'ssr', 'socks5']);

        // 3. Loon (formats Shadowsocks, ShadowsocksR, trojan, Hysteria2, tuic, socks5; skips VLESS+Reality)
        const loonRes = await convertOffline(SAMPLE_MIXED_URIS, { targetFormat: 'loon', outputScope: 'full' });
        expect(loonRes.ok).toBe(true);
        expect(loonRes.exportedCount).toBe(6);
        expect(loonRes.skippedNodes).toHaveLength(1);
        expect(loonRes.skippedNodes[0].protocol).toBe('VLESS+Reality');
        expect(loonRes.output).toContain('[General]');
        expect(loonRes.output).toContain('[Proxy]');
        expect(loonRes.output).toContain('[Remote Rule]');
        expect(loonRes.output).toContain('Hysteria2,198.51.100.12,8443');
        expect(loonRes.output).toContain('ShadowsocksR,198.51.100.16,8389');

        // 4. Quantumult X (formats trojan, shadowsocks, ssr, socks5; skips VLESS+Reality, Hysteria2, TUIC)
        const qxRes = await convertOffline(SAMPLE_MIXED_URIS, { targetFormat: 'quanx', outputScope: 'full' });
        expect(qxRes.ok).toBe(true);
        expect(qxRes.exportedCount).toBe(4);
        expect(qxRes.skippedNodes).toHaveLength(3);
        expect(qxRes.output).toContain('[server_local]');
        expect(qxRes.output).toContain('[filter_remote]');
        expect(qxRes.output).toContain('trojan=198.51.100.14:443');
        expect(qxRes.output).toContain('ssr-protocol=auth_aes128_md5');
        expect(qxRes.output).toContain('tag=US_SS_01');

        // 5. Surfboard (Android Surge-compatible: keeps Hysteria2, Trojan, SS, Socks5; skips VLESS+Reality, TUIC, SSR)
        const sbRes = await convertOffline(SAMPLE_MIXED_URIS, { targetFormat: 'surfboard', outputScope: 'full' });
        expect(sbRes.ok).toBe(true);
        expect(sbRes.exportedCount).toBe(4);
        expect(sbRes.skippedNodes).toHaveLength(3);
        expect(sbRes.output).toContain('Surfboard 不支持的协议节点');
        expect(sbRes.output).toContain('[Proxy]');
        expect(sbRes.output).not.toContain('SRC-IP');

        // 6. Nodes-only snippet mode
        const loonNodesOnly = await convertOffline(SAMPLE_MIXED_URIS, { targetFormat: 'loon', outputScope: 'nodes' });
        expect(loonNodesOnly.ok).toBe(true);
        expect(loonNodesOnly.output).not.toContain('[Proxy Group]');
        expect(loonNodesOnly.output).toContain('HK_Hy2_01 = Hysteria2');

        // 7. Reverse round-trip: Loon CONF & Quantumult X CONF & Sing-Box JSON -> Share URIs
        const reverseFromLoon = await convertOffline(loonRes.output, { targetFormat: 'uri' });
        expect(reverseFromLoon.ok).toBe(true);
        expect(reverseFromLoon.detectedFormat).toContain('Loon');
        expect(reverseFromLoon.exportedCount).toBe(6);
        expect(reverseFromLoon.output).toContain(`hy2${SEP}`);
        expect(reverseFromLoon.output).toContain(`tuic${SEP}`);
        expect(reverseFromLoon.output).toContain(`ssr${SEP}`);

        const reverseFromQx = await convertOffline(qxRes.output, { targetFormat: 'uri' });
        expect(reverseFromQx.ok).toBe(true);
        expect(reverseFromQx.detectedFormat).toContain('Quantumult X');
        expect(reverseFromQx.exportedCount).toBe(4);
        expect(reverseFromQx.output).toContain(`trojan${SEP}`);
        expect(reverseFromQx.output).toContain(`ss${SEP}`);

        const singboxRes = await convertOffline(SAMPLE_MIXED_URIS, { targetFormat: 'singbox', outputScope: 'full' });
        const reverseFromSingbox = await convertOffline(singboxRes.output, { targetFormat: 'uri' });
        expect(reverseFromSingbox.ok).toBe(true);
        expect(reverseFromSingbox.detectedFormat).toBe('Sing-Box JSON');
        expect(reverseFromSingbox.exportedCount).toBe(6); // SSR skipped by Sing-Box

        expect(fetchSpy).toHaveBeenCalledTimes(0);
    });

    it('serves /loon, /quanx, /surfboard, /clash?clash_kernel=legacy, shortlinks /l /q /f /k, /resolve, and /auto UA detection', async () => {
        expect(detectClientTargetFromUserAgent('Loon/815 CFNetwork/1496.0.7 Darwin/23.5.0')).toBe('loon');
        expect(detectClientTargetFromUserAgent('Quantumult%20X/1.5.2 (iPhone16,2; iOS 17.5)')).toBe('quanx');
        expect(detectClientTargetFromUserAgent('Surfboard/2.25.0 (Android 14)')).toBe('surfboard');
        expect(isRecognizedProxyClientUa('Loon/815 CFNetwork/1496.0.7')).toBe(true);
        expect(isRecognizedProxyClientUa('Quantumult X/1.5.2')).toBe(true);
        expect(isRecognizedProxyClientUa('Surfboard/2.25.0')).toBe(true);
        expect(isProtocolSupportedByTarget('vless', 'clash-legacy', false)).toBe(false);
        expect(isProtocolSupportedByTarget('trojan', 'clash-legacy', true)).toBe(false);
        expect(isProtocolSupportedByTarget('trojan', 'clash-legacy', false)).toBe(true);

        const adminPw = 'strong-private-pass-2026';
        const authHeader = `Basic ${Buffer.from(`admin:${adminPw}`).toString('base64')}`;
        const kv = new MemoryKVAdapter();
        const app = createApp({
            kv,
            config: { privateMode: true, adminPassword: adminPw }
        });
        const encodedConfig = encodeURIComponent(SAMPLE_MIXED_URIS);

        const loonDirect = await app.request(appUrl(`/loon?config=${encodedConfig}`), {
            headers: { Authorization: authHeader }
        });
        expect(loonDirect.status).toBe(200);
        expect(await loonDirect.text()).toContain('[Remote Rule]');

        const qxDirect = await app.request(appUrl(`/quanx?config=${encodedConfig}`), {
            headers: { Authorization: authHeader }
        });
        expect(qxDirect.status).toBe(200);
        expect(await qxDirect.text()).toContain('[server_local]');

        const sbDirect = await app.request(appUrl(`/surfboard?config=${encodedConfig}`), {
            headers: { Authorization: authHeader }
        });
        expect(sbDirect.status).toBe(200);
        const sbDirectText = await sbDirect.text();
        expect(sbDirectText).toContain('#!MANAGED-CONFIG');
        expect(sbDirectText).toContain('[Proxy]');

        const legacyDirect = await app.request(appUrl(`/clash?clash_kernel=legacy&config=${encodedConfig}`), {
            headers: { Authorization: authHeader }
        });
        expect(legacyDirect.status).toBe(200);
        const legacyYamlText = await legacyDirect.text();
        expect(legacyYamlText).toContain('Clash Legacy');
        expect(yaml.load(legacyYamlText).proxies).toHaveLength(4);

        // Shortlink creation & client-only read-only pulls /l /q /f /k + /a adaptive UA + /resolve
        const clashTargetUrl = appUrl(`/clash?client_only=true&config=${encodedConfig}`);
        const shortenRes = await app.request(appUrl('/shorten-v2'), {
            method: 'POST',
            headers: {
                Authorization: authHeader,
                'Content-Type': 'application/json',
                Origin: buildUri('https', APP_HOST)
            },
            body: JSON.stringify({ url: clashTargetUrl })
        });
        expect(shortenRes.status).toBe(200);
        const code = (await shortenRes.text()).trim();
        expect(code.length).toBeGreaterThanOrEqual(24);

        const shortLoon = await app.request(appUrl(`/l/${code}`), {
            headers: { 'User-Agent': 'Loon/815 CFNetwork/1496.0.7' }
        });
        expect(shortLoon.status).toBe(200);
        expect(await shortLoon.text()).toContain('[Remote Rule]');

        const shortQx = await app.request(appUrl(`/q/${code}`), {
            headers: { 'User-Agent': 'Quantumult%20X/1.5.2' }
        });
        expect(shortQx.status).toBe(200);
        expect(await shortQx.text()).toContain('[server_local]');

        const shortSb = await app.request(appUrl(`/f/${code}`), {
            headers: { 'User-Agent': 'Surfboard/2.25.0' }
        });
        expect(shortSb.status).toBe(200);
        expect(await shortSb.text()).toContain('[Proxy]');

        const shortLegacy = await app.request(appUrl(`/k/${code}`), {
            headers: { 'User-Agent': 'ClashForWindows/0.20.39' }
        });
        expect(shortLegacy.status).toBe(200);
        const shortLegacyText = await shortLegacy.text();
        expect(yaml.load(shortLegacyText).proxies).toHaveLength(4);

        // Adaptive /a/:code auto-dispatches Loon, QuanX (incl. %20 UA), and Surfboard by UA
        const autoLoon = await app.request(appUrl(`/a/${code}`), {
            headers: { 'User-Agent': 'Loon/815' }
        });
        expect(autoLoon.status).toBe(200);
        expect(await autoLoon.text()).toContain('[Remote Rule]');

        const autoQx = await app.request(appUrl(`/a/${code}`), {
            headers: { 'User-Agent': 'Quantumult%20X/1.5.2 (iPhone16,2; iOS 17.5)' }
        });
        expect(autoQx.status).toBe(200);
        expect(await autoQx.text()).toContain('[server_local]');

        const autoSb = await app.request(appUrl(`/a/${code}`), {
            headers: { 'User-Agent': 'Surfboard/2.25.0' }
        });
        expect(autoSb.status).toBe(200);
        expect(await autoSb.text()).toContain('Surfboard');

        // Browser UA blocked with 404 when client_only=true on /l/:code
        const browserProbe = await app.request(appUrl(`/l/${code}`), {
            headers: { 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_5) AppleWebKit/537.36' }
        });
        expect(browserProbe.status).toBe(404);

        // /resolve recognizes /l/:code, /q/:code, /f/:code, /k/:code and maps each to its target path
        const expectedResolvePaths = {
            l: '/loon?',
            q: '/quanx?',
            f: '/surfboard?',
            k: 'clash_kernel=legacy'
        };
        for (const [prefix, expectedPath] of Object.entries(expectedResolvePaths)) {
            const resolveRes = await app.request(
                appUrl(`/resolve?url=${encodeURIComponent(appUrl(`/${prefix}/${code}`))}`),
                { headers: { Authorization: authHeader } }
            );
            expect(resolveRes.status).toBe(200);
            const resolvedJson = await resolveRes.json();
            expect(resolvedJson.originalUrl).toContain(expectedPath);
        }
    });

    it('bridges Aggregator previewData RAM cache <-> Offline Converter with 0 Worker requests in formLogic', async () => {
        const prevWindow = globalThis.window;
        const prevLocalStorage = globalThis.localStorage;
        const memStorage = createMemoryStorage();

        try {
            globalThis.localStorage = memStorage;
            globalThis.window = {
                location: { origin: buildUri('https', APP_HOST), pathname: '/', search: '' },
                history: { pushState: vi.fn() },
                addEventListener: vi.fn(),
                dispatchEvent: vi.fn(),
                SubSinkerConverter,
                APP_TRANSLATIONS: {
                    processing: '处理中',
                    convert: '生成订阅',
                    shortenLinks: '生成短链',
                    shortening: '生成中',
                    showFullLinks: '完整链接',
                    saveConfig: '保存配置',
                    savingConfig: '保存中',
                    configContentRequired: '必填',
                    configSaveFailed: '失败',
                    errorGeneratingLinks: '生成失败'
                },
                PREDEFINED_RULE_SETS: { balanced: ['ads', 'ai'] }
            };

            formLogicFn();
            const vm = globalThis.window.formData();
            vm.$watch = vi.fn();
            vm.scrollToOutput = vi.fn();

            const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(() => {
                throw new Error('Zero Worker requests allowed during RAM cache bridge');
            });

            // Simulate completed node health check RAM payload
            vm.previewData = {
                nodeCount: 2,
                nodes: [
                    {
                        name: '🇭🇰 香港专线 01',
                        protocol: 'TROJAN',
                        nodePayload: {
                            origName: '🇭🇰 香港专线 01',
                            shareUri: buildUri('trojan', 'pass01@198.51.100.21:443?sni=hk-node#HK01')
                        }
                    },
                    {
                        name: '🇯🇵 东京 Reality 01',
                        protocol: 'VLESS',
                        nodePayload: {
                            origName: '🇯🇵 东京 Reality 01',
                            shareUri: buildUri('vless', '11111111-2222-4333-8444-555555555555@198.51.100.22:443?security=reality&sni=jp-node&pbk=c29tZXB1YmxpY2tleXZhbHVlMTIzNDU2Nzg5MDEyMzQ#JP01')
                        }
                    }
                ]
            };

            // 1. Import from health-check RAM cache to Offline Converter (0 network calls)
            const impRes = await vm.importFromAggregatorToConverter(SubSinkerConverter);
            expect(impRes).toEqual({ ok: true, source: 'previewCache', count: 2 });
            expect(vm.activeWorkspace).toBe('converter');
            expect(vm.converterStats.totalParsed).toBe(2);
            expect(vm.converterStats.exportedCount).toBe(2);
            expect(vm.converterOutput).toContain('proxies:');

            // 2. Switch converter target to Loon -> Reality node auto-filtered
            await vm.setConverterTarget('loon', SubSinkerConverter);
            expect(vm.converterStats.exportedCount).toBe(1);
            expect(vm.converterStats.skippedNodes).toHaveLength(1);
            expect(vm.converterOutput).toContain('[Remote Rule]');

            // 3. Swap direction (Loon config -> Share URI)
            await vm.swapConverterDirection(SubSinkerConverter);
            expect(vm.converterTarget).toBe('uri');
            expect(vm.converterOutput).toContain(`trojan${SEP}`);
            expect(vm.converterStats.exportedCount).toBe(1);

            // 4. Send back to Subscription Hub & generate 9-target links
            const sendRes = await vm.sendConverterToAggregator(SubSinkerConverter);
            expect(sendRes.ok).toBe(true);
            expect(vm.activeWorkspace).toBe('hub');
            expect(vm.input).toContain(`trojan${SEP}`);

            expect(fetchSpy).toHaveBeenCalledTimes(0);

            // 5. Verify custom mode submitForm generates all 9 links including loon, quanx, surfboard, clashLegacy
            vm.clashMode = 'custom';
            await vm.submitForm();
            expect(Object.keys(vm.generatedLinks)).toEqual([
                'auto', 'xray', 'singbox', 'clash', 'clashLegacy', 'surge', 'loon', 'quanx', 'surfboard'
            ]);
            expect(vm.generatedLinks.clashLegacy).toContain('clash_kernel=legacy');
            expect(vm.generatedLinks.loon).toContain('/loon?');
            expect(vm.generatedLinks.quanx).toContain('/quanx?');
            expect(vm.generatedLinks.surfboard).toContain('/surfboard?');
        } finally {
            globalThis.window = prevWindow;
            globalThis.localStorage = prevLocalStorage;
        }
    });
});
