import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createApp } from '../src/app/createApp.jsx';
import { formLogicFn } from '../src/components/formLogic.js';
import {
    probeTargetIpQuality,
    resolveNodeHostFromConfig,
    resetIpProbeCacheForTest,
    isPublicIpAddress,
    isSafeDomainTarget
} from '../src/services/ipProbeService.js';

const SEP = ':' + '//';
const HTTPS = 'https' + SEP;

function createFormDataInstance({ fetchImpl, editorSpy } = {}) {
    const fakeWindow = {
        APP_TRANSLATIONS: {},
        PREDEFINED_RULE_SETS: {},
        location: { origin: `${HTTPS}sub.subsinker.test`, search: '' },
        SubSinkerEditor: editorSpy || {
            has: vi.fn(() => true),
            getView: vi.fn(() => ({ focus: vi.fn() })),
            setLocked: vi.fn(),
            toggleLineComment: vi.fn(),
            toggleBlockComment: vi.fn(),
            setConfigType: vi.fn(),
            jumpToLine: vi.fn()
        },
        addEventListener: vi.fn(),
        removeEventListener: vi.fn()
    };
    const prevFetch = globalThis.fetch;
    if (fetchImpl) {
        globalThis.fetch = fetchImpl;
    }
    const run = new Function('window', '(' + formLogicFn.toString() + ')(); return window.formData();');
    const data = run(fakeWindow);
    return {
        data,
        fakeWindow,
        restoreFetch: () => {
            globalThis.fetch = prevFetch;
        }
    };
}

describe('Single-source health check, input area lock mask & per-node IP quality/purity probing', () => {
    beforeEach(() => {
        resetIpProbeCacheForTest();
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('renders #input-lock-mask, data-cm-source-probe, single-source badge, and IP quality buttons in workbench HTML', async () => {
        const app = createApp();
        const res = await app.request(`${HTTPS}sub.subsinker.test/`);
        expect(res.status).toBe(200);
        const html = await res.text();

        expect(html).toContain('data-cm-source-probe="true"');
        expect(html).toContain('id="input-lock-mask"');
        expect(html).toContain('getInputLockMessage()');
        expect(html).toContain('单源体检:');
        expect(html).toContain('体检全部输入源');
        expect(html).toContain('toggleProbeNodeIp(');
        expect(html).toContain('归属地 &amp; ASN (ip.sb)');
        expect(html).toContain('纯净度 &amp; 线路属性 (ipx.al)');
    });

    it('locks #input and blocks all editor mutations while full or single-source health check is in flight, then unlocks on completion', async () => {
        let resolveFetch;
        const fetchMock = vi.fn(() => new Promise((resolve) => {
            resolveFetch = resolve;
        }));
        const setLockedSpy = vi.fn();
        const toggleLineSpy = vi.fn();
        const toggleBlockSpy = vi.fn();

        const { data, restoreFetch } = createFormDataInstance({
            fetchImpl: fetchMock,
            editorSpy: {
                has: vi.fn(() => true),
                getView: vi.fn(() => ({ focus: vi.fn() })),
                setLocked: setLockedSpy,
                toggleLineComment: toggleLineSpy,
                toggleBlockComment: toggleBlockSpy,
                setConfigType: vi.fn(),
                jumpToLine: vi.fn()
            }
        });

        try {
            const initialInput = [
                '# 列表说明',
                '# @name=东京专线 @prefix=[JP] ',
                `vless${SEP}11111111-1111-4111-8111-111111111111@198.51.100.18:443?security=tls#Tokyo-01`,
                `trojan${SEP}secret@198.51.100.29:443#SG-02`
            ].join('\n');
            data.input = initialInput;

            // Trigger single-source health check for line 3 (preceded by @directive on line 2)
            const checkPromise = data.previewSingleSource({
                editorId: 'input',
                index: 1,
                kind: 'uri',
                label: '节点',
                startLine: 3,
                endLine: 3,
                directiveStartLine: 2,
                totalSources: 2
            });

            // Immediately locked while awaiting network response
            expect(data.isInputLocked()).toBe(true);
            expect(data.getInputLockMessage()).toContain('第 3 行');
            expect(setLockedSpy).toHaveBeenCalledWith('input', true, { probingLine: 3 });

            // All editing mutations on #input must be blocked while locked
            const preventDefaultSpy = vi.fn();
            data.handleEditorKeydown({ metaKey: true, key: '/', preventDefault: preventDefaultSpy }, 'input', 'input');
            expect(preventDefaultSpy).toHaveBeenCalledTimes(1);
            data.toggleLineComment('input', 'input');
            data.toggleBlockComment('input', 'input');
            expect(toggleLineSpy).not.toHaveBeenCalled();
            expect(toggleBlockSpy).not.toHaveBeenCalled();

            data.fillDemoNodes();
            data.cleanAndDedupeInput();
            data.removeLineRanges([{ startLine: 3, endLine: 3 }], 'remove');
            data.clearAll();
            expect(data.input).toBe(initialInput);

            // Verify only the single source slice (lines 2..3) was sent to /api/preview
            expect(fetchMock).toHaveBeenCalledTimes(1);
            const sentBody = JSON.parse(fetchMock.mock.calls[0][1].body);
            expect(sentBody.config).toContain('@name=东京专线');
            expect(sentBody.config).toContain('Tokyo-01');
            expect(sentBody.config).not.toContain('SG-02');

            // Resolve /api/preview with compact line numbers [1..2] -> must remap back to global lines [2..3]
            resolveFetch(new Response(JSON.stringify({
                nodeCount: 1,
                warnings: [],
                sources: [
                    {
                        index: 1,
                        kind: 'uri',
                        kindLabel: '节点链接',
                        label: '东京专线',
                        status: 'ok',
                        nodeCount: 1,
                        startLine: 2,
                        endLine: 2,
                        canRecomputeTransformsLocally: true,
                        nodes: [
                            {
                                name: '[JP] Tokyo-01',
                                protocol: 'VLESS',
                                region: '日本',
                                sourceIndex: 1,
                                sourceNodeIndex: 0,
                                startLine: 2,
                                endLine: 2,
                                removableSingle: true,
                                nodePayload: {
                                    clashObj: { name: '[JP] Tokyo-01', type: 'vless', server: '198.51.100.18', port: 443 }
                                }
                            }
                        ]
                    }
                ],
                nodes: [
                    {
                        name: '[JP] Tokyo-01',
                        protocol: 'VLESS',
                        region: '日本',
                        sourceIndex: 1,
                        sourceNodeIndex: 0,
                        startLine: 2,
                        endLine: 2,
                        removableSingle: true,
                        nodePayload: {
                            clashObj: { name: '[JP] Tokyo-01', type: 'vless', server: '198.51.100.18', port: 443 }
                        }
                    }
                ]
            }), { status: 200, headers: { 'Content-Type': 'application/json' } }));

            await checkPromise;

            // Unlocked after completion and remapped to original line 3 with isScopedPreview=true
            expect(data.isInputLocked()).toBe(false);
            expect(setLockedSpy).toHaveBeenLastCalledWith('input', false, { probingLine: 0 });
            expect(data.previewData.isScopedPreview).toBe(true);
            expect(data.previewData.scopedSourceLine).toBe(3);
            expect(data.previewData.sources[0].startLine).toBe(3);
            expect(data.previewData.nodes[0].startLine).toBe(3);
        } finally {
            restoreFetch();
        }
    });

    it('probes node IP quality via Cloudflare DoH + ip.sb + ipx.al, merges purity signals, caches results, and blocks SSRF targets', async () => {
        expect(isPublicIpAddress('127.0.0.1')).toBe(false);
        expect(isPublicIpAddress('10.0.0.8')).toBe(false);
        expect(isPublicIpAddress('100.64.1.2')).toBe(false);
        expect(isPublicIpAddress('192.168.1.1')).toBe(false);
        expect(isPublicIpAddress('::1')).toBe(false);
        expect(isPublicIpAddress('89.208.245.146')).toBe(true);
        expect(isSafeDomainTarget('localhost')).toBe(false);
        expect(isSafeDomainTarget('router.local')).toBe(false);
        expect(isSafeDomainTarget('jp-resi.subsinker.example')).toBe(true);

        // Private / loopback targets are rejected immediately with 0 network calls
        const zeroFetch = vi.fn();
        await expect(probeTargetIpQuality('192.168.10.5', { fetchImpl: zeroFetch })).rejects.toThrow(/内网|保留/);
        expect(zeroFetch).not.toHaveBeenCalled();

        // DNS-rebinding domain resolving to 127.0.0.1 via DoH is blocked before hitting ip.sb / ipx.al
        const rebindFetch = vi.fn(async (url) => {
            if (String(url).includes('dns-query') && String(url).includes('type=A')) {
                return new Response(JSON.stringify({
                    Answer: [{ type: 1, data: '127.0.0.1' }]
                }), { status: 200 });
            }
            return new Response(JSON.stringify({ Answer: [] }), { status: 200 });
        });
        await expect(probeTargetIpQuality('rebind.subsinker.example', { fetchImpl: rebindFetch })).rejects.toThrow(/内网|保留/);
        expect(rebindFetch).toHaveBeenCalledTimes(2); // Only DoH A + AAAA

        // Full DoH + ip.sb + ipx.al probe for a clean native residential node
        const mockUpstreamFetch = vi.fn(async (url) => {
            const u = String(url);
            if (u.includes('dns-query') && u.includes('type=A')) {
                return new Response(JSON.stringify({
                    Answer: [{ type: 1, data: '126.74.120.45' }]
                }), { status: 200 });
            }
            if (u.includes('dns-query') && u.includes('type=AAAA')) {
                return new Response(JSON.stringify({ Answer: [] }), { status: 200 });
            }
            if (u.includes('api.ip.sb/geoip/126.74.120.45')) {
                return new Response(JSON.stringify({
                    ip: '126.74.120.45',
                    country_code: 'JP',
                    country: 'Japan',
                    region: 'Tokyo',
                    city: 'Tokyo',
                    timezone: 'Asia/Tokyo',
                    asn: 17676,
                    isp: 'SoftBank BB Corp.',
                    organization: 'SoftBank Corp.'
                }), { status: 200 });
            }
            if (u.includes('ipx.al/126.74.120.45/json')) {
                return new Response(JSON.stringify({
                    ip: '126.74.120.45',
                    asn: 17676,
                    org: 'SoftBank Corp.',
                    hostname: 'softbank126074120045.bbtec.net',
                    location: { country: 'JP', city: 'Tokyo', timezone: 'Asia/Tokyo' },
                    type: { verdict: 'residential', pseudoResi: false },
                    native: { verdict: 'native', regCountry: 'JP', useCountry: 'JP' },
                    network: { humanPct: 97 },
                    health: {
                        score: 96,
                        grade: '纯净',
                        items: [
                            { label: '住宅家宽 ASN', pts: 15, src: 'ipinfo' },
                            { label: 'RIR 注册国与广播国一致', pts: 5, src: 'rir' }
                        ]
                    },
                    dnsbl: {
                        list: [
                            { zone: 'zen.spamhaus.org', status: 'clean' },
                            { zone: 'bl.spamcop.net', status: 'clean' }
                        ]
                    }
                }), { status: 200 });
            }
            return new Response('Not Found', { status: 404 });
        });

        const report = await probeTargetIpQuality('jp-home.subsinker.example', { fetchImpl: mockUpstreamFetch });
        expect(report.ok).toBe(true);
        expect(report.isDomain).toBe(true);
        expect(report.ip).toBe('126.74.120.45');
        expect(report.asn).toBe(17676);
        expect(report.location.countryCode).toBe('JP');
        expect(report.purity.score).toBe(96);
        expect(report.purity.ipType).toBe('residential');
        expect(report.purity.ipTypeLabel).toBe('住宅家宽');
        expect(report.purity.nativeVerdict).toBe('native');
        expect(report.purity.nativeLabel).toBe('原生 IP');
        expect(report.purity.dnsblHits).toBe(0);
        expect(report.purity.dnsblTotal).toBe(2);
        expect(report.providers).toEqual(['ip.sb', 'ipx.al']);

        // Second call hits 5-minute memory cache with zero additional upstream fetches
        const callCountAfterFirst = mockUpstreamFetch.mock.calls.length;
        const cachedReport = await probeTargetIpQuality('jp-home.subsinker.example', { fetchImpl: mockUpstreamFetch });
        expect(cachedReport.cached).toBe(true);
        expect(mockUpstreamFetch.mock.calls.length).toBe(callCountAfterFirst);

        // Fallback when ipx.al times out: still returns geolocation + ASN heuristic classification from ip.sb
        const fallbackFetch = vi.fn(async (url) => {
            const u = String(url);
            if (u.includes('api.ip.sb/geoip/45.76.100.20')) {
                return new Response(JSON.stringify({
                    ip: '45.76.100.20',
                    country_code: 'SG',
                    country: 'Singapore',
                    city: 'Singapore',
                    asn: 20473,
                    isp: 'The Constant Company, LLC (Vultr)'
                }), { status: 200 });
            }
            return new Response('Upstream Timeout', { status: 504 });
        });
        const fallbackReport = await probeTargetIpQuality('45.76.100.20', { fetchImpl: fallbackFetch });
        expect(fallbackReport.ok).toBe(true);
        expect(fallbackReport.purity.available).toBe(false);
        expect(fallbackReport.purity.source).toBe('ip.sb-heuristic');
        expect(fallbackReport.purity.ipType).toBe('hosting');
        expect(fallbackReport.purity.ipTypeLabel).toBe('机房托管');
    });

    it('protects POST /api/ip-probe under privateMode, resolves node host from config, and updates UI IP purity badges', async () => {
        const rawInput = `vless${SEP}11111111-1111-4111-8111-111111111111@154.21.99.88:443?security=tls#🇺🇸 洛杉矶 DMIT`;
        const resolvedHost = await resolveNodeHostFromConfig(rawInput, { sourceIndex: 1, nodeOrdinal: 0 });
        expect(resolvedHost).toBe('154.21.99.88');

        const privateApp = createApp({
            config: {
                privateMode: true,
                adminUsername: 'admin',
                adminPassword: 'strong-secret-password-2026',
                apiToken: 'probe-api-token-2026'
            }
        });

        // Unauthenticated request is rejected with 401
        const unauthRes = await privateApp.request(`${HTTPS}sub.subsinker.test/api/ip-probe`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ host: '127.0.0.1' })
        });
        expect(unauthRes.status).toBe(401);

        // Authenticated request with SSRF private host returns 400 validation error
        const authSsrfRes = await privateApp.request(`${HTTPS}sub.subsinker.test/api/ip-probe`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Authorization: 'Bearer probe-api-token-2026'
            },
            body: JSON.stringify({ host: '10.10.0.1' })
        });
        expect(authSsrfRes.status).toBe(400);

        // Verify formLogic toggleProbeNodeIp populates host-shared badge text & color classes
        const probeApiMock = vi.fn(async () => new Response(JSON.stringify({
            ok: true,
            host: '154.21.99.88',
            isDomain: false,
            ip: '154.21.99.88',
            resolvedIps: ['154.21.99.88'],
            version: 4,
            asn: 54574,
            org: 'DMIT Cloud Services',
            isp: 'DMIT, Inc.',
            location: {
                countryCode: 'US',
                countryName: 'United States',
                region: 'California',
                city: 'Los Angeles',
                timezone: 'America/Los_Angeles'
            },
            purity: {
                available: true,
                source: 'ipx.al',
                score: 88,
                grade: '纯净 (A+)',
                ipType: 'hosting',
                ipTypeLabel: '机房托管',
                pseudoResi: false,
                nativeVerdict: 'native',
                nativeLabel: '原生 IP',
                regCountry: 'US',
                useCountry: 'US',
                dnsblHits: 0,
                dnsblTotal: 42,
                humanPct: 84,
                signals: [{ label: '42 家 DNSBL 全部零命中', pts: 10, src: 'dnsbl', isRisk: false }]
            }
        }), { status: 200, headers: { 'Content-Type': 'application/json' } }));

        const { data, restoreFetch } = createFormDataInstance({ fetchImpl: probeApiMock });
        try {
            const sampleNode = {
                name: '🇺🇸 洛杉矶 DMIT',
                protocol: 'VLESS',
                sourceIndex: 1,
                sourceNodeIndex: 0,
                nodePayload: {
                    clashObj: { name: '🇺🇸 洛杉矶 DMIT', type: 'vless', server: '154.21.99.88', port: 443 }
                }
            };
            await data.toggleProbeNodeIp(sampleNode, 'source', 0);
            expect(probeApiMock).toHaveBeenCalledTimes(1);
            expect(data.isInspectedIpNode(sampleNode, 'source', 0)).toBe(true);
            expect(data.getNodeIpBadgeText(sampleNode, 0)).toBe('88分 · 机房');
            expect(data.getNodeIpBadgeClass(sampleNode, 0)).toContain('emerald');
            expect(data.formatIpLocationText(data.inspectedIpReport)).toContain('Los Angeles');
            expect(data.formatIpAsnText(data.inspectedIpReport)).toBe('AS54574 · DMIT, Inc.');
            expect(data.getIpReportExternalUrl(data.inspectedIpReport, 'ipsb')).toContain('ip.sb/ip/154.21.99.88');
            expect(data.getIpReportExternalUrl(data.inspectedIpReport, 'ipx')).toContain('ipx.al/154.21.99.88');

            // Toggling again collapses the IP card; re-opening hits in-memory cache without re-fetching
            await data.toggleProbeNodeIp(sampleNode, 'source', 0);
            expect(data.isInspectedIpNode(sampleNode, 'source', 0)).toBe(false);
            await data.toggleProbeNodeIp(sampleNode, 'global', 0);
            expect(probeApiMock).toHaveBeenCalledTimes(1);
        } finally {
            restoreFetch();
        }
    });
});
