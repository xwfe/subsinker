import { describe, it, expect, vi, afterEach } from 'vitest';
import yaml from 'js-yaml';
import { createApp } from '../src/app/createApp.jsx';
import { MemoryKVAdapter } from '../src/adapters/kv/memoryKv.js';
import { sliceClashYamlSections, parseClashYaml } from '../src/parsers/subscription/subscriptionContentParser.js';
import { fetchSubscriptionWithFormat } from '../src/parsers/subscription/httpSubscriptionFetcher.js';
import { buildNodePreview } from '../src/services/nodePreviewService.js';
import { ClashConfigBuilder } from '../src/builders/ClashConfigBuilder.js';
import { buildClashProfile } from '../src/profiles/inlineClash.js';
import { formLogicFn } from '../src/components/formLogic.js';

const makeHost = (...parts) => [...parts, 'example', 'com'].join('.');
const buildUrl = (scheme, host, path) => `${scheme}://${host}${path}`;

function buildLargeAirportYaml({ nodeCount = 60, ruleCount = 8000, secretPrefix = 'tok-airport-secret' } = {}) {
    const lines = [
        'mixed-port: 7890',
        'allow-lan: true',
        'mode: rule',
        'proxies:'
    ];
    for (let i = 1; i <= nodeCount; i++) {
        const region = i % 2 === 0 ? '日本 JP' : '新加坡 SG';
        const serverHost = makeHost(`node${i}`, 'edge-airport');
        lines.push(
            `  - { name: "${region} 专线-${String(i).padStart(2, '0')}", type: ss, server: ${serverHost}, port: ${10000 + i}, cipher: aes-128-gcm, password: "${secretPrefix}-${i}", udp: true }`
        );
    }
    const infoHost = makeHost('info', 'edge-airport');
    lines.push(
        `  - { name: "剩余流量：888 GB", type: ss, server: ${infoHost}, port: 443, cipher: aes-128-gcm, password: "${secretPrefix}-info" }`,
        'proxy-groups:',
        '  - name: "自动选择"',
        '    type: url-test',
        '    proxies:',
        '      - "新加坡 SG 专线-01"',
        'rule-providers:',
        '  reject:',
        '    type: http',
        '    behavior: domain',
        '    path: ./ruleset/reject.yaml',
        'rules:'
    );
    for (let r = 0; r < ruleCount; r++) {
        lines.push(`  - DOMAIN-SUFFIX,${makeHost(`site-${r}`)},自动选择`);
    }
    return lines.join('\n');
}

function createMemoryStorage() {
    const store = new Map();
    return {
        store,
        getItem: (k) => (store.has(k) ? store.get(k) : null),
        setItem: (k, v) => store.set(k, String(v)),
        removeItem: (k) => store.delete(k),
        clear: () => store.clear()
    };
}

describe('Cloudflare Free Tier CPU/quota optimizations & single-node offline QR sharing', () => {
    afterEach(() => {
        vi.restoreAllMocks();
        vi.unstubAllGlobals();
    });

    it('slices 8,000-line rules/rule-providers out of airport Clash YAML before yaml.load and keeps Worker parsing fast', async () => {
        const hugeYaml = buildLargeAirportYaml({ nodeCount: 60, ruleCount: 8000 });
        expect(hugeYaml.length).toBeGreaterThan(280 * 1024);

        const slicedAll = sliceClashYamlSections(hugeYaml);
        expect(slicedAll.length).toBeLessThan(20 * 1024);
        expect(slicedAll).not.toContain('DOMAIN-SUFFIX,');
        expect(slicedAll).toContain('proxy-groups:');

        const slicedProxiesOnly = sliceClashYamlSections(hugeYaml, { proxiesOnly: true });
        expect(slicedProxiesOnly).toContain('proxies:');
        expect(slicedProxiesOnly).not.toContain('proxy-groups:');

        const parsed = parseClashYaml(hugeYaml, { includeRawProxies: true });
        expect(parsed.proxies).toHaveLength(61);
        expect(parsed.rawProxies).toHaveLength(61);

        const remoteUrl = buildUrl('https', makeHost('fast-airport'), '/sub/huge');
        vi.stubGlobal('fetch', vi.fn(async () => new Response(hugeYaml, { status: 200 })));

        const t0 = performance.now();
        const preview = await buildNodePreview(remoteUrl, {
            mode: 'custom',
            filterInfoNodes: true,
            includeNodePayloads: true
        });
        const elapsedMs = performance.now() - t0;

        expect(preview.nodeCount).toBe(60);
        expect(preview.filteredInfoCount).toBe(1);
        expect(preview.nodes[0].nodePayload.shareUri).toMatch(/^ss:\/\//);
        expect(elapsedMs).toBeLessThan(80);

        const customBuilder = new ClashConfigBuilder(remoteUrl, 'minimal', [], null, 'zh-CN', 'clash.meta');
        const builtYaml = await customBuilder.build();
        expect(builtYaml).toContain('_auto_provider_');

        const inlineProfile = await buildClashProfile(remoteUrl, 'inline');
        expect(inlineProfile.config.proxies).toHaveLength(61);
    });

    it('caches upstream subscription fetches within warm isolate TTL and bypasses on forceRefresh', async () => {
        const cacheUrl = buildUrl('https', makeHost('cache-test'), '/sub/warm');
        const yamlPayload = buildLargeAirportYaml({ nodeCount: 3, ruleCount: 10 });
        let upstreamHits = 0;

        vi.stubGlobal('fetch', vi.fn(async () => {
            upstreamHits += 1;
            return new Response(yamlPayload, { status: 200 });
        }));

        const first = await fetchSubscriptionWithFormat(cacheUrl, 'clash.meta', { enableCacheInTest: true });
        const second = await fetchSubscriptionWithFormat(cacheUrl, 'clash.meta', { enableCacheInTest: true });
        expect(first.format).toBe('clash');
        expect(second.content).toBe(first.content);
        expect(upstreamHits).toBe(1);

        await fetchSubscriptionWithFormat(cacheUrl, 'clash.meta', {
            enableCacheInTest: true,
            forceRefresh: true
        });
        expect(upstreamHits).toBe(2);
    });

    it('keeps default /api/preview redacted while returning in-memory nodePayloads when includeNodePayloads is true', async () => {
        const kv = new MemoryKVAdapter();
        const app = createApp({ kv });
        const secretToken = 'super-secret-hy2-token-999';
        const edgeHost = makeHost('jp-edge');
        const rawInput = `${buildUrl('hy2', `${secretToken}@${edgeHost}:8443`, `/?sni=${edgeHost}`)}#${encodeURIComponent('日本 大阪 HY2')}`;

        const defaultRes = await app.request(buildUrl('http', 'localhost', '/api/preview'), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ config: rawInput, mode: 'custom' })
        });
        expect(defaultRes.status).toBe(200);
        const defaultBodyText = await defaultRes.text();
        expect(defaultBodyText).not.toContain(secretToken);
        expect(defaultBodyText).not.toContain('nodePayload');

        const richRes = await app.request(buildUrl('http', 'localhost', '/api/preview'), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                config: rawInput,
                mode: 'custom',
                includeNodePayloads: true
            })
        });
        expect(richRes.status).toBe(200);
        const richJson = await richRes.json();
        expect(richJson.nodes).toHaveLength(1);
        expect(richJson.nodes[0].nodePayload.shareUri).toContain(secretToken);
        expect(richJson.nodes[0].nodePayload.clashObj.password).toBe(secretToken);
        expect(richJson.nodes[0].nodePayload.singboxObj.password).toBe(secretToken);
    });

    it('executes post-health-check source viewing, single-node QR, filters, per-source transforms, source removal, and inline submit with 0 extra Worker requests', async () => {
        expect(formLogicFn.toString()).not.toContain('__name(');

        const kv = new MemoryKVAdapter();
        const app = createApp({ kv });
        const remoteA = buildUrl('https', makeHost('sub-a'), '/pool');
        const sgHost = makeHost('sg-manual');
        const tkHost = makeHost('tk1', 'sub-a');
        const infoHost = makeHost('info', 'sub-a');
        const manualVless = `${buildUrl('vless', `11111111-2222-3333-4444-555555555555@${sgHost}:443`, `/?security=tls&type=ws&sni=${sgHost}`)}#${encodeURIComponent('新加坡 手工节点')}`;

        const airportYaml = [
            'proxies:',
            `  - { name: "日本 东京 01", type: ss, server: ${tkHost}, port: 8388, cipher: aes-128-gcm, password: "pw-tk1" }`,
            `  - { name: "日本 东京 01 镜像", type: ss, server: ${tkHost}, port: 8388, cipher: aes-128-gcm, password: "pw-tk1" }`,
            `  - { name: "套餐到期：2027-12-31", type: ss, server: ${infoHost}, port: 8388, cipher: aes-128-gcm, password: "pw-info" }`
        ].join('\n');

        const memStorage = createMemoryStorage();
        const workerCalls = [];
        const fakeWindow = {
            location: { origin: buildUrl('https', 'c.xdw.cc.cd', ''), search: '', pathname: '/' },
            history: { replaceState: vi.fn() },
            jsyaml: yaml,
            APP_TRANSLATIONS: {},
            PREDEFINED_RULE_SETS: {}
        };

        vi.stubGlobal('window', fakeWindow);
        vi.stubGlobal('localStorage', memStorage);
        vi.stubGlobal('navigator', { clipboard: { writeText: vi.fn(async () => {}) } });

        vi.stubGlobal('fetch', vi.fn(async (reqOrUrl, init = {}) => {
            const urlStr = typeof reqOrUrl === 'string' ? reqOrUrl : reqOrUrl.url;
            if (urlStr === remoteA) {
                return new Response(airportYaml, { status: 200 });
            }
            workerCalls.push({ url: urlStr, method: init.method || 'GET' });
            const fullUrl = urlStr.startsWith('http')
                ? urlStr
                : buildUrl('http', 'localhost', urlStr);
            return app.request(fullUrl, init);
        }));

        formLogicFn();
        const vm = fakeWindow.formData();
        vm.$nextTick = (cb) => cb && cb();
        vm.notify = vi.fn();
        vm.input = `${remoteA}\n${manualVless}`;
        vm.clashMode = 'inline';
        vm.dedupeNodes = true;
        vm.filterInfoNodes = false;
        vm.autoShorten = false;

        // 1. Initial health check: exactly 1 Worker call (`POST /api/preview`)
        await vm.runNodeHealthCheck();
        expect(workerCalls.map(c => c.url)).toEqual(['/api/preview']);
        expect(vm.previewData.nodeCount).toBe(3);
        expect(vm.previewData.dedupedCount).toBe(1);

        // Verify localStorage snapshot never persisted plaintext node passwords
        const persistedDump = JSON.stringify(Array.from(memStorage.store.entries()));
        expect(persistedDump).not.toContain('pw-tk1');
        expect(persistedDump).not.toContain('11111111-2222-3333-4444-555555555555');

        // 2. Click node to view multi-format source code -> 0 extra Worker calls!
        const targetNode = vm.previewData.nodes[0];
        await vm.toggleInspectNode(targetNode, 'global', 0);
        expect(workerCalls).toHaveLength(1);
        expect(vm.inspectedNodeDetail).toBeTruthy();
        expect(vm.inspectedNodeDetail.formats.clash).toContain('pw-tk1');
        expect(vm.inspectedNodeDetail.formats.uri).toMatch(/^ss:\/\//);
        expect(vm.inspectedNodeDetail.formats.singbox).toContain('"type": "shadowsocks"');
        expect(vm.inspectedNodeDetail.formats.surge).toContain(tkHost);

        // 3. Click single-node QR button -> 0 extra Worker calls & generates offline SVG QR!
        await vm.openSingleNodeQrModal(targetNode, 0);
        expect(workerCalls).toHaveLength(1);
        expect(vm.qrModalOpen).toBe(true);
        expect(vm.qrModalIsSingleNode).toBe(true);
        expect(vm.qrModalTitle).toBe('日本 东京 01');
        expect(vm.qrModalUrl).toMatch(/^ss:\/\//);
        expect(vm.qrSvgHtml).toContain('<svg');
        expect(vm.qrModalNodeMeta).toContain('SS');

        // 4. Toggle filterInfoNodes & dedupeNodes locally -> 0 extra Worker calls!
        vm.filterInfoNodes = true;
        expect(vm.recomputePreviewFromCache()).toBe(true);
        expect(workerCalls).toHaveLength(1);
        expect(vm.previewData.nodeCount).toBe(2);
        expect(vm.previewData.filteredInfoCount).toBe(1);

        vm.dedupeNodes = false;
        expect(vm.recomputePreviewFromCache()).toBe(true);
        expect(workerCalls).toHaveLength(1);
        expect(vm.previewData.nodeCount).toBe(3);

        // 5. Apply per-source @prefix & @exclude in 单源独立策略 -> 0 extra Worker calls!
        const firstSrc = vm.previewData.sources[0];
        vm.toggleInspectSource(firstSrc);
        vm.sourcePolicyDraft.name = '主力机场';
        vm.sourcePolicyDraft.prefix = '[主力] ';
        vm.sourcePolicyDraft.exclude = '镜像';
        await vm.applySourcePolicy(firstSrc);
        expect(workerCalls).toHaveLength(1);
        expect(vm.previewData.nodes.map(n => n.name)).toEqual([
            '[主力] 日本 东京 01',
            '新加坡 手工节点'
        ]);
        expect(vm.previewData.nodes[0].nodePayload.shareUri).toContain(encodeURIComponent('[主力] 日本 东京 01'));

        // 6. Exclude a single node -> keeps row in-place with excluded: true for 1-click undo while active nodeCount drops to 1 (0 extra Worker calls!)
        vm.excludeSingleNode(vm.previewData.nodes[0]);
        expect(workerCalls).toHaveLength(1);
        expect(vm.previewData.nodeCount).toBe(1);
        expect(vm.previewData.nodes.map(n => ({ name: n.name, excluded: n.excluded }))).toEqual([
            { name: '[主力] 日本 东京 01', excluded: true },
            { name: '新加坡 手工节点', excluded: false }
        ]);

        // 7. Remove first source -> 0 extra Worker calls!
        await vm.removeSingleSource(vm.previewData.sources[0]);
        expect(workerCalls).toHaveLength(1);
        expect(vm.previewData.sources).toHaveLength(1);
        expect(vm.previewData.nodeCount).toBe(1);

        // 8. Click 生成订阅 in inline mode with fresh previewData -> skips /clash/validate (0 extra Worker calls!)
        await vm.submitForm();
        expect(workerCalls.filter(c => c.url.includes('/clash/validate'))).toHaveLength(0);
        expect(vm.generatedLinks.clash).toContain('/clash?');
    });

    it('renders single-node QR buttons on per-source & global node lists and source viewer toolbar without x-cloak inside x-for', async () => {
        const kv = new MemoryKVAdapter();
        const app = createApp({ kv });
        const res = await app.request(buildUrl('http', 'localhost', '/'));
        expect(res.status).toBe(200);
        const html = await res.text();

        expect(html).toContain('openSingleNodeQrModal(sNode, sIdx)');
        expect(html).toContain('openSingleNodeQrModal(node, nIdx)');
        expect(html).toContain('openSingleNodeQrModal(inspectedNodeSummary)');
        expect(html).toContain('分享二维码');
        expect(html).toContain('qrModalIsSingleNode');
        expect(html).toContain('复制节点链接');

        // Ensure zero x-cloak inside <template x-for="...">
        const xForBlocks = html.split('<template x-for=').slice(1);
        for (const block of xForBlocks) {
            const inner = block.split('</template>')[0] || '';
            expect(inner).not.toContain('x-cloak');
        }
    });
});
