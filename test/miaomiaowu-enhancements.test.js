import { describe, it, expect, vi, afterEach } from 'vitest';
import yaml from 'js-yaml';
import { createApp } from '../src/app/createApp.jsx';
import { MemoryKVAdapter } from '../src/adapters/kv/memoryKv.js';
import {
    parseSubscriptionUserinfoHeader,
    aggregateSubscriptionUserinfos
} from '../src/utils/subscriptionUserinfo.js';
import {
    isRecognizedProxyClientUa,
    detectClientTargetFromUserAgent,
    getProtocolClientCompatibility
} from '../src/utils/clientDetector.js';
import { formLogicFn } from '../src/components/formLogic.js';

const SEP = [':', '/', '/'].join('');
const buildUrl = (scheme, host, path = '') => `${scheme}${SEP}${host}${path}`;
const makeHost = (...parts) => [...parts, 'example', 'com'].join('.');
const APP_HOST = ['c', 'xdw', 'cc', 'cd'].join('.');
const appUrl = (path) => buildUrl('https', APP_HOST, path);

const AIRPORT_A_YAML = `proxies:
  - name: "🇭🇰 香港专线 01"
    type: trojan
    server: hk1.example.com
    port: 443
    password: pass-hk-01
    sni: hk1.example.com
  - name: "🇯🇵 东京 VLESS 01"
    type: vless
    server: jp1.example.com
    port: 443
    uuid: 11111111-2222-4333-8444-555555555555
    tls: true
    servername: jp1.example.com
`;

const AIRPORT_B_YAML = `proxies:
  - name: "🇸🇬 新加坡 BGP 01"
    type: ss
    server: sg1.example.com
    port: 8388
    cipher: aes-128-gcm
    password: pass-sg-01
`;

function createMemoryStorage() {
    const store = new Map();
    return {
        getItem: (k) => (store.has(k) ? store.get(k) : null),
        setItem: (k, v) => { store.set(k, String(v)); },
        removeItem: (k) => { store.delete(k); },
        clear: () => { store.clear(); }
    };
}

describe('Miaomiaowu / MiaomiaowuX inspired enhancements', () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('parses float traffic counters, guards against expire=0 (1970 bug), and aggregates multi-airport subscription-userinfo across all endpoints', async () => {
        const parsedZero = parseSubscriptionUserinfoHeader('upload=1024.8; download=2048.4; total=10240; expire=0');
        expect(parsedZero).toMatchObject({
            upload: 1024,
            download: 2048,
            used: 3072,
            total: 10240,
            expire: null
        });

        const futureEarly = Math.floor(Date.now() / 1000) + 5 * 86400;
        const futureLate = Math.floor(Date.now() / 1000) + 40 * 86400;
        const agg = aggregateSubscriptionUserinfos([
            `upload=1073741824.9; download=2147483648.2; total=10737418240; expire=${futureLate}`,
            `upload=536870912; download=1073741824; total=21474836480; expire=${futureEarly}`,
            'upload=100; download=200; total=0; expire=0'
        ]);
        expect(agg.sourceCount).toBe(3);
        expect(agg.quotaSourceCount).toBe(2);
        expect(agg.unlimitedSourceCount).toBe(1);
        expect(agg.upload).toBe(1073741824 + 536870912 + 100);
        expect(agg.download).toBe(2147483648 + 1073741824 + 200);
        expect(agg.total).toBe(10737418240 + 21474836480);
        expect(agg.expire).toBe(futureEarly);
        expect(agg.header).toBe(`upload=${agg.upload}; download=${agg.download}; total=${agg.total}; expire=${futureEarly}`);

        const hostA = makeHost('airport-a');
        const hostB = makeHost('airport-b');
        const urlA = buildUrl('https', hostA, '/sub/a');
        const urlB = buildUrl('https', hostB, '/sub/b');

        vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
            const reqUrl = typeof input === 'string' ? input : input.url;
            const hostname = new URL(reqUrl).hostname;
            if (hostname === hostA) {
                return new Response(AIRPORT_A_YAML, {
                    status: 200,
                    headers: {
                        'Subscription-Userinfo': 'upload=1000000000; download=2000000000; total=10000000000; expire=0'
                    }
                });
            }
            if (hostname === hostB) {
                return new Response(AIRPORT_B_YAML, {
                    status: 200,
                    headers: {
                        'subscription-userinfo': `upload=500000000; download=1500000000; total=20000000000; expire=${futureEarly}`
                    }
                });
            }
            return new Response('Not Found', { status: 404 });
        });

        const app = createApp();
        const combinedInput = `${urlA}\n${urlB}`;

        // 1. /api/preview exposes per-source userinfo and aggregated trafficSummary
        const previewRes = await app.request(appUrl('/api/preview'), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ config: combinedInput, mode: 'custom' })
        });
        expect(previewRes.status).toBe(200);
        const preview = await previewRes.json();
        expect(preview.sources[0].userinfo).toMatchObject({
            used: 3000000000,
            total: 10000000000,
            expire: null
        });
        expect(preview.sources[1].userinfo).toMatchObject({
            used: 2000000000,
            total: 20000000000,
            expire: futureEarly
        });
        expect(preview.trafficSummary).toMatchObject({
            sourceCount: 2,
            used: 5000000000,
            total: 30000000000,
            expire: futureEarly
        });

        const expectedHeader = `upload=1500000000; download=3500000000; total=30000000000; expire=${futureEarly}`;

        // 2. Clash inline mode returns aggregated subscription-userinfo header
        const inlineRes = await app.request(
            appUrl(`/clash?clash_mode=inline&config=${encodeURIComponent(combinedInput)}`)
        );
        expect(inlineRes.status).toBe(200);
        expect(inlineRes.headers.get('subscription-userinfo')).toBe(expectedHeader);

        // 3. Clash custom, Sing-Box, Surge, and Xray all return aggregated subscription-userinfo header
        for (const endpoint of ['/clash', '/singbox', '/surge', '/xray']) {
            const res = await app.request(
                appUrl(`${endpoint}?config=${encodeURIComponent(combinedInput)}&expand_providers=true`)
            );
            expect(res.status).toBe(200);
            expect(res.headers.get('subscription-userinfo')).toBe(expectedHeader);
        }
    });

    it('routes /auto and /a/:code adaptively by client User-Agent, enforces client_only=true anti-browser/bot guard, and supports shortcode rotation', async () => {
        expect(detectClientTargetFromUserAgent('ClashParty/1.7.0')).toBe('clash');
        expect(detectClientTargetFromUserAgent('mihomo/1.19.3')).toBe('clash');
        expect(detectClientTargetFromUserAgent('SFI/1.11.4 (iOS; sing-box 1.11.4)')).toBe('singbox');
        expect(detectClientTargetFromUserAgent('Surge iOS/3300')).toBe('surge');
        expect(detectClientTargetFromUserAgent('Shadowrocket/2.2.60 CFNetwork')).toBe('xray');

        expect(isRecognizedProxyClientUa('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36')).toBe(false);
        expect(isRecognizedProxyClientUa('TelegramBot (like TwitterBot)')).toBe(false);
        expect(isRecognizedProxyClientUa('Mozilla/5.0 MicroMessenger/8.0.50')).toBe(false);
        expect(isRecognizedProxyClientUa('ClashParty/1.7.0')).toBe(true);
        expect(isRecognizedProxyClientUa('Shadowrocket/2.2.60')).toBe(true);

        const kv = new MemoryKVAdapter();
        const adminPassword = 'super-secret-admin-pw';
        const authHeader = `Basic ${btoa(`admin:${adminPassword}`)}`;
        const app = createApp({
            kv,
            config: { privateMode: true, adminPassword }
        });

        const manualTrojan = buildUrl('trojan', `pass123@${makeHost('hk-relay')}:443`, `?sni=${makeHost('hk-relay')}#🇭🇰 香港节点`);
        const longClashUrl = appUrl(`/clash?config=${encodeURIComponent(manualTrojan)}&client_only=true`);

        // Create short code as authenticated admin
        const createRes = await app.request(appUrl('/shorten-v2'), {
            method: 'POST',
            headers: {
                Authorization: authHeader,
                Origin: buildUrl('https', APP_HOST),
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({ url: longClashUrl })
        });
        expect(createRes.status).toBe(200);
        const firstCode = (await createRes.text()).trim();
        expect(firstCode.length).toBeGreaterThanOrEqual(24);

        // /a/:code is whitelisted in privateMode for proxy clients without admin cookies,
        // while client_only=true blocks browsers and link-preview bots with silent 404!
        const browserRes = await app.request(appUrl(`/a/${firstCode}`), {
            headers: { 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/131.0.0.0 Safari/537.36' }
        });
        expect(browserRes.status).toBe(404);

        const botRes = await app.request(appUrl(`/c/${firstCode}`), {
            headers: { 'User-Agent': 'TelegramBot (like TwitterBot)' }
        });
        expect(botRes.status).toBe(404);

        // Proxy clients hit the exact same /a/:code URL and receive their native format!
        const clashRes = await app.request(appUrl(`/a/${firstCode}`), {
            headers: { 'User-Agent': 'ClashParty/1.7.0' }
        });
        expect(clashRes.status).toBe(200);
        const clashDoc = yaml.load(await clashRes.text());
        expect(clashDoc.proxies[0].name).toBe('🇭🇰 香港节点');

        const singboxRes = await app.request(appUrl(`/a/${firstCode}`), {
            headers: { 'User-Agent': 'sing-box/1.12.0' }
        });
        expect(singboxRes.status).toBe(200);
        const sbDoc = JSON.parse(await singboxRes.text());
        expect(sbDoc.outbounds.some((o) => o.tag === '🇭🇰 香港节点')).toBe(true);

        const surgeRes = await app.request(appUrl(`/a/${firstCode}`), {
            headers: { 'User-Agent': 'Surge/3200 CFNetwork' }
        });
        expect(surgeRes.status).toBe(200);
        expect(await surgeRes.text()).toContain(`🇭🇰 香港节点 = trojan, ${makeHost('hk-relay')}, 443`);

        const xrayRes = await app.request(appUrl(`/a/${firstCode}`), {
            headers: { 'User-Agent': 'Shadowrocket/2.2.60' }
        });
        expect(xrayRes.status).toBe(200);
        const decodedXray = atob((await xrayRes.text()).trim());
        expect(decodedXray).toContain(`trojan${SEP}`);

        // /resolve supports /a/:code for authenticated admin restoration
        const resolveRes = await app.request(
            appUrl(`/resolve?url=${encodeURIComponent(appUrl(`/a/${firstCode}`))}`),
            { headers: { Authorization: authHeader } }
        );
        expect(resolveRes.status).toBe(200);
        const resolvedJson = await resolveRes.json();
        expect(resolvedJson.originalUrl).toContain('/auto?');

        // Rotate short code: revokes firstCode immediately and issues a brand-new code
        const rotateRes = await app.request(appUrl('/shorten-v2'), {
            method: 'POST',
            headers: {
                Authorization: authHeader,
                Origin: buildUrl('https', APP_HOST),
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                url: longClashUrl,
                revokeCode: firstCode,
                forceRotate: true
            })
        });
        expect(rotateRes.status).toBe(200);
        const rotatedCode = (await rotateRes.text()).trim();
        expect(rotatedCode).not.toBe(firstCode);

        // Old code returns 404 even for valid Clash client UA
        const oldAfterRotate = await app.request(appUrl(`/a/${firstCode}`), {
            headers: { 'User-Agent': 'ClashParty/1.7.0' }
        });
        expect(oldAfterRotate.status).toBe(404);

        // New code works immediately
        const newAfterRotate = await app.request(appUrl(`/a/${rotatedCode}`), {
            headers: { 'User-Agent': 'ClashParty/1.7.0' }
        });
        expect(newAfterRotate.status).toBe(200);
    });

    it('maps cross-source @dialer and @dialer-copy across Clash, Sing-Box, and Surge while preventing direct-IP leaks when relay is offline or unsupported', async () => {
        const relayHost = makeHost('relay-sub');
        const relayUrl = buildUrl('https', relayHost, '/clash');
        let relayOnline = true;

        vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
            const reqUrl = typeof input === 'string' ? input : input.url;
            if (new URL(reqUrl).hostname === relayHost) {
                if (!relayOnline) {
                    return new Response('Bad Gateway', { status: 502 });
                }
                return new Response(AIRPORT_A_YAML, { status: 200 });
            }
            return new Response('Not Found', { status: 404 });
        });

        const app = createApp();
        const resiHost = makeHost('us-resi');
        const resiSocks = buildUrl('socks5', `user1:pass1@${resiHost}:1080`, '#🇺🇸 美国原生家宽');
        const chainedConfig = [
            relayUrl,
            `${resiSocks} // @dialer="🇭🇰 香港专线 01" @dialer-copy`
        ].join('\n');

        // 1. Inline Clash: emits both direct node and [链式] node with dialer-proxy
        const inlineRes = await app.request(
            appUrl(`/clash?clash_mode=inline&config=${encodeURIComponent(chainedConfig)}`)
        );
        expect(inlineRes.status).toBe(200);
        const inlineDoc = yaml.load(await inlineRes.text());
        const directNode = inlineDoc.proxies.find((p) => p.name === '🇺🇸 美国原生家宽');
        const chainedNode = inlineDoc.proxies.find((p) => p.name === '🇺🇸 美国原生家宽 [链式]');
        expect(directNode['dialer-proxy']).toBeUndefined();
        expect(chainedNode['dialer-proxy']).toBe('🇭🇰 香港专线 01');

        // 2. Sing-Box: maps @dialer to detour and strips dialer-proxy
        const sbRes = await app.request(
            appUrl(`/singbox?config=${encodeURIComponent(chainedConfig)}`)
        );
        expect(sbRes.status).toBe(200);
        const sbDoc = JSON.parse(await sbRes.text());
        const sbDirect = sbDoc.outbounds.find((o) => o.tag === '🇺🇸 美国原生家宽');
        const sbChained = sbDoc.outbounds.find((o) => o.tag === '🇺🇸 美国原生家宽 [链式]');
        expect(sbDirect.detour).toBeUndefined();
        expect(sbChained.detour).toBe('🇭🇰 香港专线 01');
        expect(sbChained['dialer-proxy']).toBeUndefined();

        // 3. Surge: maps @dialer to underlying-proxy=🇭🇰 香港专线 01 AND reports skipped VLESS compatibility comment
        const surgeRes = await app.request(
            appUrl(`/surge?config=${encodeURIComponent(chainedConfig)}`)
        );
        expect(surgeRes.status).toBe(200);
        const surgeText = await surgeRes.text();
        expect(surgeText).toContain(`🇺🇸 美国原生家宽 = socks5, ${resiHost}, 1080, user1, pass1`);
        expect(surgeText).toContain(`🇺🇸 美国原生家宽 [链式] = socks5, ${resiHost}, 1080, user1, pass1, udp-relay=true, underlying-proxy=🇭🇰 香港专线 01`);
        expect(surgeText).toContain('# SubSinker 客户端兼容保护：已自动跳过 1 个 Surge 不支持的协议节点');

        // 4. Surge safety when @dialer points to a VLESS node (unsupported in Surge):
        // Chained SOCKS5 node is also safely commented out instead of referencing a missing underlying-proxy!
        const vlessDialerConfig = [
            relayUrl,
            `${resiSocks} // @dialer="🇯🇵 东京 VLESS 01"`
        ].join('\n');
        const surgeVlessChainRes = await app.request(
            appUrl(`/surge?config=${encodeURIComponent(vlessDialerConfig)}`)
        );
        expect(surgeVlessChainRes.status).toBe(200);
        const surgeVlessText = await surgeVlessChainRes.text();
        expect(surgeVlessText).toContain('# 🇺🇸 美国原生家宽: Surge 未启用前置代理「🇯🇵 东京 VLESS 01」，已安全跳过该链式节点');
        const proxyGroupSection = surgeVlessText.split('[Proxy Group]')[1] || '';
        expect(proxyGroupSection).not.toContain('🇺🇸 美国原生家宽');

        // 5. Relay offline safety in inline Clash: if relay source goes 502, @dialer-only landing node is dropped
        // rather than leaking direct IP or crashing the remaining healthy sources!
        relayOnline = false;
        const backupSs = buildUrl('ss', `YWVzLTEyOC1nY206cGFzcw==@${makeHost('sg-backup')}:8388`, '#🇸🇬 备用节点');
        const offlineRelayConfig = [
            relayUrl,
            `${resiSocks} // @dialer="🇭🇰 香港专线 01"`,
            backupSs
        ].join('\n');
        const degradedInlineRes = await app.request(
            appUrl(`/clash?clash_mode=inline&config=${encodeURIComponent(offlineRelayConfig)}`)
        );
        expect(degradedInlineRes.status).toBe(200);
        const degradedDoc = yaml.load(await degradedInlineRes.text());
        expect(degradedDoc.proxies.map((p) => p.name)).toEqual(['🇸🇬 备用节点']);
    });

    it('recomputes @dialer, @dialer-copy, compatibility badges, and trafficSummary in browser RAM with zero extra Worker requests', async () => {
        const origWindow = globalThis.window;
        const origLocalStorage = globalThis.localStorage;
        const origFetch = globalThis.fetch;
        const origDocument = globalThis.document;

        try {
            globalThis.localStorage = createMemoryStorage();
            globalThis.window = {
                location: { origin: buildUrl('https', APP_HOST), href: appUrl('/'), search: '' },
                history: { replaceState: vi.fn() },
                APP_TRANSLATIONS: {},
                PREDEFINED_RULE_SETS: { balanced: ['Ad Block'] },
                APP_LANG: 'zh-CN'
            };
            globalThis.document = {
                querySelector: () => null,
                getElementById: () => null
            };

            const hostA = makeHost('ram-sub-a');
            const urlA = buildUrl('https', hostA, '/feed');
            const resiSocks = buildUrl('socks5', `u:p@${makeHost('us-isp')}:1080`, '#🇺🇸 家宽落地');
            const futureExp = Math.floor(Date.now() / 1000) + 10 * 86400;

            const app = createApp();
            let previewApiCalls = 0;

            globalThis.fetch = vi.fn(async (url, init = {}) => {
                const urlStr = typeof url === 'string' ? url : url.url;
                if (urlStr === '/api/preview') {
                    previewApiCalls += 1;
                    return app.request(appUrl('/api/preview'), init);
                }
                if (urlStr.startsWith(`https${SEP}`) && new URL(urlStr).hostname === hostA) {
                    return new Response(AIRPORT_A_YAML, {
                        status: 200,
                        headers: {
                            'subscription-userinfo': `upload=1073741824; download=2147483648; total=10737418240; expire=${futureExp}`
                        }
                    });
                }
                return new Response('Not Found', { status: 404 });
            });

            formLogicFn();
            const vm = window.formData();
            vm.$watch = () => {};
            vm.init();

            vm.input = `${urlA}\n${resiSocks}`;
            await vm.previewNodes();
            expect(previewApiCalls).toBe(1);
            expect(vm.previewData.nodeCount).toBe(3);
            expect(vm.previewData.trafficSummary.used).toBe(3221225472);

            const vlessNode = vm.previewData.nodes.find((n) => n.protocol === 'VLESS');
            expect(vlessNode.unsupportedClients).toEqual(['Surge']);
            expect(getProtocolClientCompatibility('ssr').unsupportedClients).toEqual(['Sing-Box', 'Surge']);

            // Apply @dialer + @dialer-copy to Source #2 locally -> 0 extra /api/preview Worker calls!
            const src2 = vm.previewData.sources[1];
            vm.toggleInspectSource(src2);
            expect(vm.getDialerCandidatesForSource(2)).toContain('🇭🇰 香港专线 01');
            vm.sourcePolicyDraft.dialer = '🇭🇰 香港专线 01';
            vm.sourcePolicyDraft.dialerCopy = true;
            await vm.applySourcePolicy(src2, true);

            expect(previewApiCalls).toBe(1);
            expect(vm.input).toContain('@dialer="🇭🇰 香港专线 01" @dialer-copy');
            expect(vm.previewData.nodeCount).toBe(4);
            const clonedNode = vm.previewData.nodes.find((n) => n.name === '🇺🇸 家宽落地 [链式]');
            expect(clonedNode).toBeTruthy();
            expect(clonedNode.dialerProxy).toBe('🇭🇰 香港专线 01');
            expect(clonedNode.nodePayload.clashObj['dialer-proxy']).toBe('🇭🇰 香港专线 01');
            expect(clonedNode.nodePayload.singboxObj.detour).toBe('🇭🇰 香港专线 01');
            expect(clonedNode.nodePayload.surgeLine).toContain('underlying-proxy=🇭🇰 香港专线 01');

            // Removing Source #1 locally recomputes trafficSummary to undefined with 0 extra Worker requests!
            vm.removeSingleSource(vm.previewData.sources[0]);
            expect(previewApiCalls).toBe(1);
            expect(vm.previewData.trafficSummary).toBeUndefined();
        } finally {
            globalThis.window = origWindow;
            globalThis.localStorage = origLocalStorage;
            globalThis.fetch = origFetch;
            globalThis.document = origDocument;
        }
    });

    it('switches rule-set download mirrors statelessly across Clash, Sing-Box, and Surge', async () => {
        const app = createApp();
        const manualSs = buildUrl('ss', `YWVzLTEyOC1nY206cGFzcw==@${makeHost('hk-edge')}:8388`, '#🇭🇰 香港节点');
        const rulesParam = encodeURIComponent(JSON.stringify(['AI Services', 'Google']));
        const jsdelivrHost = ['testingcf', 'jsdelivr', 'net'].join('.');
        const ghProxyHost = ['gh-proxy', 'com'].join('.');
        const ghRawHost = ['raw', 'githubusercontent', 'com'].join('.');

        // 1. jsDelivr mirror
        const clashJsdelivr = await app.request(
            appUrl(`/clash?config=${encodeURIComponent(manualSs)}&selectedRules=${rulesParam}&ruleset_mirror=jsdelivr`),
            { headers: { 'User-Agent': 'mihomo/1.19.3' } }
        );
        expect(clashJsdelivr.status).toBe(200);
        const clashText = await clashJsdelivr.text();
        expect(clashText).toContain(`${jsdelivrHost}/gh/MetaCubeX/meta-rules-dat@meta/geo/`);
        expect(clashText).not.toContain(ghProxyHost);

        const sbJsdelivr = await app.request(
            appUrl(`/singbox?config=${encodeURIComponent(manualSs)}&selectedRules=${rulesParam}&ruleset_mirror=jsdelivr`)
        );
        expect(sbJsdelivr.status).toBe(200);
        const sbText = await sbJsdelivr.text();
        expect(sbText).toContain(`${jsdelivrHost}/gh/MetaCubeX/meta-rules-dat@sing/geo/geosite/`);
        expect(sbText).not.toContain(ghProxyHost);

        // 2. Direct GitHub Raw mirror
        const surgeGithub = await app.request(
            appUrl(`/surge?config=${encodeURIComponent(manualSs)}&selectedRules=${rulesParam}&ruleset_mirror=github`)
        );
        expect(surgeGithub.status).toBe(200);
        const surgeText = await surgeGithub.text();
        expect(surgeText).toContain(`${ghRawHost}/NSZA156/surge-geox-rules/release/geo/geosite/`);
        expect(surgeText).not.toContain(ghProxyHost);
    });
});
