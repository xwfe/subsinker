import { describe, it, expect, vi } from 'vitest';
import { createApp } from '../src/app/createApp.jsx';
import { formLogicFn } from '../src/components/formLogic.js';
import { MemoryKVAdapter } from '../src/adapters/kv/memoryKv.js';
import { ShortLinkService } from '../src/services/shortLinkService.js';
import { ConfigStorageService } from '../src/services/configStorageService.js';

describe('Workbench layout hierarchy, deduplicated UI controls & 18-line editor', () => {
    it('deduplicates navbar/footer links, renders 18-line input editor, danger-red reset, renamed actions, and merges Local Clash into Subscription Links', async () => {
        const app = createApp();
        const origin = ['https:', '//sub.xuker.test'].join('');
        const res = await app.request(`${origin}/`);
        expect(res.status).toBe(200);
        const html = await res.text();

        // 1. Top <nav> removes duplicate 文档 / GitHub links; bottom <footer> keeps them solely
        const navMatch = html.match(/<nav[\s\S]*?<\/nav>/);
        const footerMatch = html.match(/<footer[\s\S]*?<\/footer>/);
        expect(navMatch).not.toBeNull();
        expect(footerMatch).not.toBeNull();
        expect(navMatch[0]).not.toContain('GitHub');
        expect(navMatch[0]).not.toContain('aria-label="文档"');
        expect(footerMatch[0]).toContain('GitHub');
        expect(footerMatch[0]).toContain('aria-label="文档"');

        // 2. Layout hierarchy: header snapshots -> primary 18-line input card -> output dock -> optional settings
        const headerSnapIdx = html.indexOf('操作快照');
        const primaryCardIdx = html.indexOf('id="primary-workbench-card"');
        const inputEditorIdx = html.indexOf('id="input"');
        const modeSelectIdx = html.indexOf('id="clash-mode"');
        const outputDockIdx = html.indexOf('id="workbench-output"');
        const resultsIdx = html.indexOf('id="subscription-results"');
        const inlineClashIdx = html.indexOf('id="inline-local-clash-panel"');
        const previewPanelIdx = html.indexOf('id="node-preview-panel"');
        const optionalCardIdx = html.indexOf('id="optional-settings-card"');

        expect(headerSnapIdx).toBeGreaterThan(-1);
        expect(headerSnapIdx).toBeLessThan(primaryCardIdx);
        expect(primaryCardIdx).toBeLessThan(inputEditorIdx);
        expect(inputEditorIdx).toBeLessThan(modeSelectIdx);
        expect(modeSelectIdx).toBeLessThan(outputDockIdx);
        expect(outputDockIdx).toBeLessThan(resultsIdx);
        expect(resultsIdx).toBeLessThan(inlineClashIdx);
        expect(inlineClashIdx).toBeLessThan(previewPanelIdx);
        expect(previewPanelIdx).toBeLessThan(optionalCardIdx);

        // 3. Separate Local Clash header modal is removed and merged into #subscription-results
        expect(html).not.toContain('localClashModalOpen');
        expect(html).toContain('本地内核');
        expect(html).toContain('直推内核热加载');

        // 4. Default 18-line main input editor + renamed primary buttons + danger-red reset
        expect(html).toContain('rows="18"');
        expect(html).toContain('h-[402px] min-h-[402px]');
        expect(html).toContain('生成订阅');
        expect(html).toContain('节点体检');
        expect(html).not.toContain('预览过滤结果');
        expect(html).toContain('hover:bg-red-600 hover:text-white');
    });

    it('switches active output tab via switchOutputTab, resets all inputs & custom configs on clearAll, and skips duplicate snapshot POSTs', async () => {
        const origin = ['https:', '//sub.xuker.test'].join('');
        const sep = ':' + '//';
        const sampleNode = `vless${sep}11111111-1111-4111-8111-111111111111@node.xuker.test:443#Tokyo`;
        let snapshotPostCount = 0;

        const fetchMock = vi.fn(async (url, init = {}) => {
            const u = String(url);
            if (u === '/api/preview') {
                return Response.json({
                    nodeCount: 1,
                    sources: [{ index: 1, kind: 'uri', kindLabel: 'VLESS', status: 'ok', nodeCount: 1, startLine: 1, endLine: 1 }],
                    protocolCounts: { vless: 1 },
                    regionCounts: { JP: 1 },
                    warnings: [],
                    nodes: [{ name: 'Tokyo', protocol: 'vless', region: 'JP', sourceIndex: 1, removableSingle: true, startLine: 1, endLine: 1 }]
                });
            }
            if (u.endsWith('/shorten-v2')) {
                return new Response('0123456789abcdef0123456789abcdef');
            }
            if (u === '/api/snapshots') {
                if ((init.method || 'GET').toUpperCase() === 'POST') {
                    snapshotPostCount += 1;
                    return Response.json({
                        ok: true,
                        synced: true,
                        item: {
                            id: 'snap_20261217_abcdefgh',
                            createdAt: Date.now(),
                            dateKey: '2026-12-17',
                            scope: 'synced',
                            kind: 'convert'
                        }
                    }, { status: 201 });
                }
                return Response.json({ ok: true, synced: true, items: [] });
            }
            return new Response('not found', { status: 404 });
        });

        const store = new Map();
        const storage = {
            setItem: vi.fn((k, v) => store.set(k, String(v))),
            getItem: vi.fn((k) => (store.has(k) ? store.get(k) : '')),
            removeItem: vi.fn((k) => store.delete(k))
        };
        const dispatched = [];
        const fakeWindow = {
            APP_TRANSLATIONS: { confirmClearAll: '确认重置？' },
            PREDEFINED_RULE_SETS: { balanced: ['AI Services'], minimal: [] },
            location: { origin, href: `${origin}/?configId=singbox_12345678`, search: '?configId=singbox_12345678' },
            history: { replaceState: vi.fn() },
            dispatchEvent: (e) => dispatched.push(e)
        };
        const confirmMock = vi.fn(() => true);
        const FakeCustomEvent = function (type, init) {
            this.type = type;
            this.detail = init?.detail;
        };
        const run = new Function(
            'window', 'fetch', 'localStorage', 'alert', 'confirm', 'CustomEvent',
            '(' + formLogicFn.toString() + ')(); return window.formData();'
        );
        const data = run(fakeWindow, fetchMock, storage, vi.fn(), confirmMock, FakeCustomEvent);
        data.selectedRules = ['AI Services'];
        data.input = sampleNode;

        // Running node health check focuses preview tab
        await data.previewNodes();
        expect(data.getActiveOutputTab()).toBe('preview');
        expect(data.previewData.nodeCount).toBe(1);

        // Switching to links tab auto-generates subscription links when not yet generated
        await data.switchOutputTab('links');
        expect(data.getActiveOutputTab()).toBe('links');
        expect(data.generatedLinks.clash).toContain('/clash?');
        expect(snapshotPostCount).toBe(1);

        // Regenerating the exact same subscription link does NOT re-POST duplicate snapshot to backend
        await data.submitForm();
        expect(snapshotPostCount).toBe(1);

        // Modifying custom configs then calling clearAll() resets EVERY input and configuration to factory defaults
        data.clashMode = 'inline';
        data.dedupeNodes = false;
        data.filterInfoNodes = false;
        data.excludeNodes = '倍率|测试';
        data.selectedPredefinedRule = 'minimal';
        data.groupByCountry = true;
        data.includeAutoSelect = false;
        data.expandProviders = true;
        data.enableClashUI = true;
        data.externalController = '0.0.0.0:9090';
        data.customUA = 'clash.meta';
        data.configType = 'clash';
        data.configEditor = 'port: 7890';
        data.currentConfigId = 'clash_abcdefgh';
        data.customShortCode = '0123456789abcdef0123456789abcdef';
        expect(data.hasResettableState()).toBe(true);

        data.clearAll();
        expect(confirmMock).toHaveBeenCalledTimes(1);
        expect(data.input).toBe('');
        expect(data.clashMode).toBe('standard');
        expect(data.dedupeNodes).toBe(true);
        expect(data.filterInfoNodes).toBe(true);
        expect(data.excludeNodes).toBe('');
        expect(data.selectedPredefinedRule).toBe('balanced');
        expect(data.selectedRules).toEqual(['AI Services']);
        expect(data.groupByCountry).toBe(false);
        expect(data.includeAutoSelect).toBe(true);
        expect(data.expandProviders).toBe(false);
        expect(data.enableClashUI).toBe(false);
        expect(data.externalController).toBe('');
        expect(data.customUA).toBe('');
        expect(data.configType).toBe('singbox');
        expect(data.configEditor).toBe('');
        expect(data.currentConfigId).toBe('');
        expect(data.customShortCode).toBe('');
        expect(data.generatedLinks).toBeNull();
        expect(data.previewData).toBeNull();
        expect(dispatched.some((e) => e.type === 'restore-custom-rules' && Array.isArray(e.detail?.rules) && e.detail.rules.length === 0)).toBe(true);
        expect(data.hasResettableState()).toBe(false);
    });
});

describe('Backend KV storage deduplication for identical subscriptions & configs', () => {
    it('reuses existing random shortCode and performs zero redundant KV writes when identical subscription link is shortened repeatedly', async () => {
        const kv = new MemoryKVAdapter();
        const putSpy = vi.spyOn(kv, 'put');
        const shortLinks = new ShortLinkService(kv);

        const q1 = '?config=vless%3A%2F%2Fnode.xuker.test%3A443%23HK&ua=&group_by_country=true';
        const q1Reordered = '?group_by_country=true&ua=&config=vless%3A%2F%2Fnode.xuker.test%3A443%23HK';

        const firstCode = await shortLinks.createShortLink(q1);
        expect(firstCode).toHaveLength(32);
        const putsAfterFirst = putSpy.mock.calls.length;
        expect(putsAfterFirst).toBe(2); // shortCode + reverse hash index
        const keyCountAfterFirst = kv.store.size;

        // Repeat with identical query (and reordered query params): reuses same shortCode with ZERO new KV writes
        const secondCode = await shortLinks.createShortLink(q1);
        const thirdCode = await shortLinks.createShortLink(q1Reordered);
        expect(secondCode).toBe(firstCode);
        expect(thirdCode).toBe(firstCode);
        expect(putSpy.mock.calls.length).toBe(putsAfterFirst);
        expect(kv.store.size).toBe(keyCountAfterFirst);

        // Repeat with explicit custom shortCode & identical payload: skips redundant kv.put
        const fixedCode = 'fixed_secure_shortcode_0123456789';
        await shortLinks.createShortLink(q1, fixedCode);
        const putsAfterFixed = putSpy.mock.calls.length;
        await shortLinks.createShortLink(q1, fixedCode);
        expect(putSpy.mock.calls.length).toBe(putsAfterFixed);
    });

    it('reuses existing configId without allocating duplicate KV records when saving identical base config', async () => {
        const kv = new MemoryKVAdapter();
        const putSpy = vi.spyOn(kv, 'put');
        const configs = new ConfigStorageService(kv);

        const id1 = await configs.saveConfig('singbox', '{\n  "log": { "level": "info" }\n}');
        const putsAfterFirst = putSpy.mock.calls.length;
        const id2 = await configs.saveConfig('singbox', '{"log":{"level":"info"}}');

        expect(id2).toBe(id1);
        expect(putSpy.mock.calls.length).toBe(putsAfterFirst);
        expect(kv.store.size).toBe(2);
    });
});
