import { describe, it, expect, vi } from 'vitest';
import { createApp } from '../src/app/createApp.jsx';
import { formLogicFn } from '../src/components/formLogic.js';
import { MemoryKVAdapter } from '../src/adapters/kv/memoryKv.js';
import { ShortLinkService } from '../src/services/shortLinkService.js';
import { ConfigStorageService } from '../src/services/configStorageService.js';
import { createCloudflareRuntime } from '../src/runtime/cloudflare.js';
import { buildNodePreview } from '../src/services/nodePreviewService.js';

describe('Workbench layout hierarchy, top history/logout, custom mode & single bottom submit', () => {
    it('places 操作历史 & 退出 in top Navbar, 节点体检 in workbench header, 自定义 clashMode=custom, merged 本机 Clash 测活, and single bottom 重置 + 生成订阅', async () => {
        const origin = ['https:', '//sub.xuker.test'].join('');

        // Verify ADMIN_PASSWORD alone automatically enables privateMode so 退出 is never missing
        const autoPrivateRuntime = createCloudflareRuntime({ ADMIN_PASSWORD: 'test-password-123456789' });
        expect(autoPrivateRuntime.config.privateMode).toBe(true);

        const authHeader = `Basic ${btoa('admin:test-password-123456789')}`;
        const app = createApp(autoPrivateRuntime);
        const res = await app.request(`${origin}/`, {
            headers: { Authorization: authHeader }
        });
        expect(res.status).toBe(200);
        const html = await res.text();

        // 1. Top <nav> contains 操作历史 and visible 退出, without duplicate 文档 / GitHub
        const navMatch = html.match(/<nav[\s\S]*?<\/nav>/);
        const footerMatch = html.match(/<footer[\s\S]*?<\/footer>/);
        expect(navMatch).not.toBeNull();
        expect(footerMatch).not.toBeNull();
        expect(navMatch[0]).toContain('操作历史');
        expect(navMatch[0]).toContain('/auth/logout');
        expect(navMatch[0]).toContain('<span>退出</span>');
        expect(navMatch[0]).not.toContain('GitHub');
        expect(navMatch[0]).not.toContain('aria-label="文档"');
        expect(footerMatch[0]).toContain('GitHub');
        expect(footerMatch[0]).toContain('aria-label="文档"');

        // 2. Workbench header right side places 节点体检 where 操作快照 used to be
        const navEndIdx = html.indexOf('</nav>');
        const headerNodeCheckIdx = html.indexOf('id="header-node-check-btn"');
        const primaryCardIdx = html.indexOf('id="primary-workbench-card"');
        const inputEditorIdx = html.indexOf('id="input"');
        const modeSelectIdx = html.indexOf('id="clash-mode"');
        const optionalCardIdx = html.indexOf('id="optional-settings-card"');
        const bottomSubmitBarIdx = html.indexOf('id="bottom-submit-bar"');
        const bottomResetIdx = html.indexOf('id="bottom-reset-btn"');
        const bottomGenerateIdx = html.indexOf('id="bottom-generate-btn"');
        const outputDockIdx = html.indexOf('id="workbench-output"');
        const resultsIdx = html.indexOf('id="subscription-results"');
        const previewPanelIdx = html.indexOf('id="node-preview-panel"');
        const mergedClashProbeIdx = html.indexOf('id="local-clash-probe-panel"');

        expect(navEndIdx).toBeLessThan(headerNodeCheckIdx);
        expect(headerNodeCheckIdx).toBeLessThan(primaryCardIdx);
        expect(primaryCardIdx).toBeLessThan(inputEditorIdx);
        expect(inputEditorIdx).toBeLessThan(modeSelectIdx);
        expect(modeSelectIdx).toBeLessThan(optionalCardIdx);
        expect(optionalCardIdx).toBeLessThan(bottomSubmitBarIdx);
        expect(bottomSubmitBarIdx).toBeLessThan(bottomResetIdx);
        expect(bottomResetIdx).toBeLessThan(bottomGenerateIdx);
        expect(bottomGenerateIdx).toBeLessThan(outputDockIdx);
        expect(outputDockIdx).toBeLessThan(resultsIdx);
        expect(resultsIdx).toBeLessThan(previewPanelIdx);
        expect(previewPanelIdx).toBeLessThan(mergedClashProbeIdx);

        // 3. clashMode = 'custom' ("自定义") replaces old "标准多端"
        expect(html).toContain('<option value="custom">');
        expect(html).toContain("clashMode = 'custom'");
        expect(html).not.toContain('标准多端');

        // 4. "本地内核" is removed from subscription links and merged into "本机 Clash 测活"
        expect(html).not.toContain('id="inline-local-clash-panel"');
        expect(html).not.toContain('<span>本地内核</span>');
        expect(html).toContain('本机 Clash 测活');
        expect(html).toContain('直推本地内核热加载');

        // 5. Only ONE submit ("生成订阅") button exists across the entire page, located at the bottom
        const submitButtons = html.match(/type="submit"/g) || [];
        expect(submitButtons).toHaveLength(1);
        expect(html).not.toContain('套用改动并刷新链接');
        expect(html).not.toContain('套用配置并生成订阅');
        expect(html).not.toContain('立即刷新订阅');

        // 6. 18-line default editor + per-source node breakdown & raw source code viewer in 节点体检
        expect(html).toContain('rows="18"');
        expect(html).toContain('h-[402px] min-h-[402px]');
        expect(html).toContain('toggleInspectSource(src)');
        expect(html).toContain('详情 / 源码');
        expect(html).toContain('getSourceRawLines(src)');
    });

    it('inspects per-source nodes and raw source lines on click, uses clashMode=custom by default, and resets all state to custom defaults', async () => {
        const origin = ['https:', '//sub.xuker.test'].join('');
        const sep = ':' + '//';
        const line1 = `vless${sep}11111111-1111-4111-8111-111111111111@jp.xuker.test:443?security=reality&pbk=demoKey&sid=01#🇯🇵 Tokyo-01`;
        const line2 = `hy2${sep}pass@sg.xuker.test:8443?sni=sg.xuker.test#🇸🇬 Singapore-02`;
        const multiInput = `${line1}\n${line2}`;

        // Real nodePreviewService returns per-source nodes & protocol/region breakdown
        const realPreview = await buildNodePreview(multiInput, { mode: 'custom' });
        expect(realPreview.mode).toBe('custom');
        expect(realPreview.sources).toHaveLength(2);
        expect(realPreview.sources[0].nodes).toHaveLength(1);
        expect(realPreview.sources[0].nodes[0].name).toBe('🇯🇵 Tokyo-01');
        expect(realPreview.sources[0].protocolCounts).toEqual({ VLESS: 1 });
        expect(realPreview.sources[1].nodes[0].name).toBe('🇸🇬 Singapore-02');

        let snapshotPostCount = 0;
        const fetchMock = vi.fn(async (url, init = {}) => {
            const u = String(url);
            if (u === '/api/preview') {
                return Response.json(realPreview);
            }
            if (u === '/api/snapshots') {
                if ((init.method || 'GET').toUpperCase() === 'POST') {
                    snapshotPostCount += 1;
                    return Response.json({
                        ok: true,
                        synced: true,
                        item: {
                            id: 'snap_20261218_abcdefgh',
                            createdAt: Date.now(),
                            dateKey: '2026-12-18',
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
        expect(data.clashMode).toBe('custom');
        data.selectedRules = ['AI Services'];
        data.input = multiInput;

        // Header 节点体检 runs preview and allows clicking each source row to inspect its nodes & raw source code
        await data.runNodeHealthCheck();
        expect(data.getActiveOutputTab()).toBe('preview');
        const src2 = data.previewData.sources[1];
        data.toggleInspectSource(src2);
        expect(data.inspectedSourceIndex).toBe(2);
        expect(data.getSourceNodes(src2).map((n) => n.name)).toEqual(['🇸🇬 Singapore-02']);
        expect(data.getSourceRawLines(src2)).toEqual([{ lineNumber: 2, content: line2 }]);
        data.toggleInspectSource(src2);
        expect(data.inspectedSourceIndex).toBe(0);

        // Single bottom 生成订阅 generates all 4 client links in custom mode and deduplicates repeated clicks
        await data.handleFormSubmit();
        expect(data.getActiveOutputTab()).toBe('links');
        expect(Object.keys(data.generatedLinks)).toEqual(['xray', 'singbox', 'clash', 'surge']);
        expect(snapshotPostCount).toBe(1);
        await data.handleFormSubmit();
        expect(snapshotPostCount).toBe(1);

        // Reset restores clashMode='custom' and clears all inputs & custom configurations
        data.clashMode = 'inline';
        data.groupByCountry = true;
        data.excludeNodes = '测试';
        data.clearAll();
        expect(data.clashMode).toBe('custom');
        expect(data.input).toBe('');
        expect(data.groupByCountry).toBe(false);
        expect(data.excludeNodes).toBe('');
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
        expect(putsAfterFirst).toBe(2);
        const keyCountAfterFirst = kv.store.size;

        const secondCode = await shortLinks.createShortLink(q1);
        const thirdCode = await shortLinks.createShortLink(q1Reordered);
        expect(secondCode).toBe(firstCode);
        expect(thirdCode).toBe(firstCode);
        expect(putSpy.mock.calls.length).toBe(putsAfterFirst);
        expect(kv.store.size).toBe(keyCountAfterFirst);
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
