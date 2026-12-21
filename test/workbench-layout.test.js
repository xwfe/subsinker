import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, vi } from 'vitest';
import { createApp } from '../src/app/createApp.jsx';
import { formLogicFn } from '../src/components/formLogic.js';
import { MemoryKVAdapter } from '../src/adapters/kv/memoryKv.js';
import { ShortLinkService } from '../src/services/shortLinkService.js';
import { ConfigStorageService } from '../src/services/configStorageService.js';
import { createCloudflareRuntime } from '../src/runtime/cloudflare.js';
import { buildNodePreview } from '../src/services/nodePreviewService.js';
import { upsertAdminPasswordInDevVars } from '../scripts/set-admin-password.mjs';

describe('Workbench layout hierarchy, persistent preview in primary card & Alpine v3 expression safety', () => {
    it('places #node-preview-panel at the bottom of #primary-workbench-card, contains zero Alpine v3 x-for destructuring or nested template x-cloak, and keeps a single bottom submit', async () => {
        const origin = ['https:', '//sub.subsinker.test'].join('');

        // ADMIN_PASSWORD automatically enables privateMode so 退出 is always present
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

        // 2. #node-preview-panel is directly inside the bottom of #primary-workbench-card (before #optional-settings-card)
        const navEndIdx = html.indexOf('</nav>');
        const headerNodeCheckIdx = html.indexOf('id="header-node-check-btn"');
        const primaryCardIdx = html.indexOf('id="primary-workbench-card"');
        const inputEditorIdx = html.indexOf('id="input"');
        const modeSelectIdx = html.indexOf('id="clash-mode"');
        const previewPanelIdx = html.indexOf('id="node-preview-panel"');
        const collapsePreviewBtnIdx = html.indexOf('id="collapse-preview-btn"');
        const previewPanelBodyIdx = html.indexOf('id="node-preview-panel-body"');
        const mergedClashProbeIdx = html.indexOf('id="local-clash-probe-panel"');
        const nodesTableWrapIdx = html.indexOf('id="preview-nodes-table-wrap"');
        const nodeSearchInputIdx = html.indexOf('id="preview-node-search-input"');
        const nodeSourceSelectIdx = html.indexOf('id="preview-node-source-select"');
        const toggleNodesListBtnIdx = html.indexOf('id="toggle-preview-nodes-btn"');
        const nodesTableBodyIdx = html.indexOf('id="preview-nodes-table-body"');
        const sourceDiagnosticsIdx = html.indexOf('id="source-diagnostics-section"');
        const optionalCardIdx = html.indexOf('id="optional-settings-card"');
        const bottomSubmitBarIdx = html.indexOf('id="bottom-submit-bar"');
        const bottomResetIdx = html.indexOf('id="bottom-reset-btn"');
        const bottomGenerateIdx = html.indexOf('id="bottom-generate-btn"');
        const outputDockIdx = html.indexOf('id="workbench-output"');
        const resultsIdx = html.indexOf('id="subscription-results"');

        expect(navEndIdx).toBeLessThan(headerNodeCheckIdx);
        expect(headerNodeCheckIdx).toBeLessThan(primaryCardIdx);
        expect(primaryCardIdx).toBeLessThan(inputEditorIdx);
        expect(inputEditorIdx).toBeLessThan(modeSelectIdx);
        expect(modeSelectIdx).toBeLessThan(previewPanelIdx);
        expect(previewPanelIdx).toBeLessThan(collapsePreviewBtnIdx);
        expect(collapsePreviewBtnIdx).toBeLessThan(previewPanelBodyIdx);
        expect(previewPanelBodyIdx).toBeLessThan(mergedClashProbeIdx);
        expect(mergedClashProbeIdx).toBeLessThan(nodesTableWrapIdx);
        expect(nodesTableWrapIdx).toBeLessThan(nodeSearchInputIdx);
        // Node list toggle button sits right after the source dropdown, replacing the static match-count text
        expect(nodeSearchInputIdx).toBeLessThan(nodeSourceSelectIdx);
        expect(nodeSourceSelectIdx).toBeLessThan(toggleNodesListBtnIdx);
        expect(toggleNodesListBtnIdx).toBeLessThan(nodesTableBodyIdx);
        expect(html).not.toContain("'匹配 ' + getFilteredPreviewNodes().length");
        expect(html).toContain('togglePreviewPanelCollapse()');
        expect(html).toContain('id="preview-header-actions"');
        expect(html).not.toContain('id="excluded-nodes-undo-bar"');
        expect(html).toContain('isNodeRowExcluded(node)');
        expect(html).toContain('line-through');
        expect(html).toContain('撤销屏蔽');
        expect(html).toContain('屏蔽节点');
        expect(html).toContain('triggerToastAction()');
        expect(html).toContain('inset-y-0 right-0 w-7 flex items-center justify-center');
        // Top-mounted node list & instant search MUST sit ABOVE per-source diagnostics so users never scroll to the bottom
        expect(nodesTableBodyIdx).toBeLessThan(sourceDiagnosticsIdx);
        expect(sourceDiagnosticsIdx).toBeLessThan(optionalCardIdx);
        expect(optionalCardIdx).toBeLessThan(bottomSubmitBarIdx);
        expect(bottomSubmitBarIdx).toBeLessThan(bottomResetIdx);
        expect(bottomResetIdx).toBeLessThan(bottomGenerateIdx);
        expect(bottomGenerateIdx).toBeLessThan(outputDockIdx);
        expect(outputDockIdx).toBeLessThan(resultsIdx);

        // Verify #node-preview-panel sits inside <section id="primary-workbench-card">...</section>
        const primarySectionEndIdx = html.indexOf('</section>', primaryCardIdx);
        expect(previewPanelIdx).toBeGreaterThan(primaryCardIdx);
        expect(previewPanelIdx).toBeLessThan(primarySectionEndIdx);

        // 3. Guard against Alpine.js v3 regressions:
        //    - NO array destructuring `x-for="[a, b] in ..."` (Alpine 3.13 parseForExpression rejects `[a, b]`)
        //    - NO `x-cloak` nested inside `<template ...>...</template>` (Alpine never un-cloaks cloned template children)
        const xForAttrs = [...html.matchAll(/x-for="([^"]+)"/g)].map((m) => m[1]);
        expect(xForAttrs.length).toBeGreaterThan(5);
        for (const expr of xForAttrs) {
            expect(expr.trim().startsWith('[')).toBe(false);
        }
        const templateBlocks = [...html.matchAll(/<template\b[\s\S]*?<\/template>/g)].map((m) => m[0]);
        for (const block of templateBlocks) {
            expect(block).not.toContain('x-cloak');
        }

        // 4. 纯净节点池 (inline) ordered FIRST before 自定义 (custom) + single submit button + 18-line editor
        const inlineOptIdx = html.indexOf('<option value="inline">');
        const customOptIdx = html.indexOf('<option value="custom">');
        expect(inlineOptIdx).toBeGreaterThan(-1);
        expect(customOptIdx).toBeGreaterThan(inlineOptIdx);

        const inlineBtnIdx = html.indexOf('<span>纯净节点池</span>', modeSelectIdx);
        const customBtnIdx = html.indexOf('<span>自定义</span>', modeSelectIdx);
        expect(inlineBtnIdx).toBeGreaterThan(modeSelectIdx);
        expect(customBtnIdx).toBeGreaterThan(inlineBtnIdx);

        expect(html).not.toContain('标准多端');
        const submitButtons = html.match(/type="submit"/g) || [];
        expect(submitButtons).toHaveLength(1);
        expect(html).toContain('rows="18"');
        expect(html).toContain('h-[402px] min-h-[402px]');

        // 5. Mobile UX & viewport hardening: safe-area, iOS input auto-zoom guard, coarse touch targets, zero-overflow tables & bottom-sheets
        expect(html).toContain('viewport-fit=cover');
        expect(html).toContain('@supports (-webkit-touch-callout: none)');
        expect(html).toContain('font-size: 16px !important');
        expect(html).toContain('@media (pointer: coarse)');
        expect(html).toContain('max-sm:h-[256px] max-sm:min-h-[236px]');
        expect(html).toContain('flex-nowrap sm:flex-wrap');
        expect(html).toContain('hidden sm:table-cell');
        expect(html).toContain('items-end sm:items-center justify-center p-0 sm:p-4');
        expect(html).toContain('rounded-t-2xl sm:rounded-2xl');

        const loginRes = await app.request(`${origin}/`, {
            headers: { Accept: 'text/html' }
        });
        expect(loginRes.status).toBe(401);
        const loginHtml = await loginRes.text();
        expect(loginHtml).toContain('viewport-fit=cover');
        expect(loginHtml).toContain('min-height: 100dvh');

        // Verify formData() defaults clashMode to 'inline' and upsertAdminPasswordInDevVars syncs .dev.vars cleanly
        const fakeWin = { APP_TRANSLATIONS: {}, PREDEFINED_RULE_SETS: {} };
        const mk = new Function('window', '(' + formLogicFn.toString() + ')(); return window.formData();');
        expect(mk(fakeWin).clashMode).toBe('inline');

        const updatedDevVars = upsertAdminPasswordInDevVars(
            '# local secrets\nADMIN_PASSWORD="old-pass"\nAPI_TOKEN="tok-123"\n',
            'new-pass-456'
        );
        expect(updatedDevVars).toBe('# local secrets\nADMIN_PASSWORD="new-pass-456"\nAPI_TOKEN="tok-123"\n');
    });

    it('expands/collapses 节点清单 and source details, and keeps result panels persistently open across edits until explicitly collapsed', async () => {
        const origin = ['https:', '//sub.subsinker.test'].join('');
        const sep = ':' + '//';
        const line1 = `vless${sep}11111111-1111-4111-8111-111111111111@jp.subsinker.test:443?security=reality&pbk=demoKey&sid=01#🇯🇵 Tokyo-01`;
        const line2 = `hy2${sep}pass@sg.subsinker.test:8443?sni=sg.subsinker.test#🇸🇬 Singapore-02`;
        const multiInput = `${line1}\n${line2}`;

        const realPreview = await buildNodePreview(multiInput, { mode: 'custom' });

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
        const watchers = new Map();
        const fakeWindow = {
            APP_TRANSLATIONS: { confirmClearAll: '确认重置？' },
            PREDEFINED_RULE_SETS: { balanced: ['AI Services'], minimal: [] },
            location: { origin, href: `${origin}/`, search: '' },
            history: { replaceState: vi.fn() },
            dispatchEvent: vi.fn(),
            addEventListener: vi.fn()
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
        data.$watch = (prop, cb) => { watchers.set(prop, cb); };
        data.init();
        data.input = multiInput;

        // 1. Run node health check & verify toCountEntries + togglePreviewNodesTable expand/collapse
        await data.runNodeHealthCheck();
        expect(data.previewData).not.toBeNull();
        expect(data.previewStale).toBe(false);
        expect(data.toCountEntries(data.previewData.protocolCounts)).toEqual([
            { label: 'VLESS', count: 1 },
            { label: 'Hysteria2', count: 1 }
        ]);
        // Node list opens immediately at the top after health check and combines expand/collapse + live match count
        expect(data.previewPanelCollapsed).toBe(false);
        expect(data.showPreviewNodesTable).toBe(true);
        expect(data.getFilteredPreviewNodes()).toHaveLength(2);
        expect(data.getNodesTableToggleLabel()).toBe('收起清单 (2/2)');
        data.toggleQuickNodeSearch('VLESS');
        expect(data.isQuickNodeSearchActive('VLESS')).toBe(true);
        expect(data.getFilteredPreviewNodes().map((n) => n.protocol)).toEqual(['VLESS']);
        expect(data.getNodesTableToggleLabel()).toBe('收起清单 (1/2)');
        data.togglePreviewNodesTable();
        expect(data.showPreviewNodesTable).toBe(false);
        expect(data.getNodesTableToggleLabel()).toBe('展开清单 (1/2)');
        data.togglePreviewNodesTable();
        expect(data.showPreviewNodesTable).toBe(true);
        data.clearNodeListFilters();
        expect(data.getFilteredPreviewNodes()).toHaveLength(2);
        expect(data.getNodesTableToggleLabel()).toBe('收起清单 (2/2)');

        // 2. Per-source row click expands and collapses node breakdown + raw source code
        const src2 = data.previewData.sources[1];
        data.toggleInspectSource(src2);
        expect(data.inspectedSourceIndex).toBe(2);
        expect(data.getSourceNodes(src2).map((n) => n.name)).toEqual(['🇸🇬 Singapore-02']);
        expect(data.getSourceRawLines(src2)).toEqual([{ lineNumber: 2, content: line2 }]);

        // 3. Generate subscription links
        await data.handleFormSubmit();
        expect(data.generatedLinks).not.toBeNull();
        expect(snapshotPostCount).toBe(1);

        // 4a. Pure comment or blank-line edits MUST be ignored by previewStale & linksStale!
        data.input = `${multiInput}\n# user comment\n/* archived note */`;
        watchers.get('input')(data.input);
        expect(data.previewData).not.toBeNull();
        expect(data.previewStale).toBe(false);
        expect(data.generatedLinks).not.toBeNull();
        expect(data.linksStale).toBe(false);

        // 4b. Editing active node content marks stale WITHOUT closing previewData or generatedLinks!
        data.input = `${data.input}\n${line2}#extra`;
        watchers.get('input')(data.input);
        expect(data.previewData).not.toBeNull();
        expect(data.previewStale).toBe(true);
        expect(data.showPreviewNodesTable).toBe(true);
        expect(data.generatedLinks).not.toBeNull();
        expect(data.linksStale).toBe(true);

        data.clashMode = 'inline';
        watchers.get('clashMode')('inline');
        expect(data.previewData).not.toBeNull();
        expect(data.generatedLinks).not.toBeNull();

        // 5. Health-check panel header collapse button non-destructively collapses/expands without discarding previewData
        data.togglePreviewPanelCollapse();
        expect(data.previewPanelCollapsed).toBe(true);
        expect(data.previewData).not.toBeNull();
        expect(data.previewData.nodeCount).toBe(2);
        data.togglePreviewClashConfigPanel();
        expect(data.previewPanelCollapsed).toBe(false);
        expect(data.previewClashConfigOpen).toBe(true);
        data.togglePreviewPanelCollapse();
        expect(data.previewPanelCollapsed).toBe(true);
        await data.runNodeHealthCheck();
        expect(data.previewPanelCollapsed).toBe(false);
        expect(data.previewData).not.toBeNull();

        // Full clear helper still resets previewData cleanly
        data.collapsePreviewPanel();
        expect(data.previewData).toBeNull();
        expect(data.previewPanelCollapsed).toBe(false);
        expect(data.showPreviewNodesTable).toBe(false);
        expect(data.generatedLinks).not.toBeNull();

        data.collapseSubscriptionResults();
        expect(data.generatedLinks).toBeNull();
        expect(data.linksStale).toBe(false);
    });

    it('supports reversible node blocking (toast undo, chip unexclude, per-source restore) and inline editor QR generation', async () => {
        const { SubSinkerConverter } = await import('../src/client/converterEntry.js');
        const origin = ['https:', '//sub.subsinker.test'].join('');
        const sep = ':' + '//';
        const subLine = `https${sep}airport.subsinker.test/api/v1/client/subscribe?token=demo`;
        const vlessLine = `vless${sep}11111111-1111-4111-8111-111111111111@jp.subsinker.test:443?security=reality&pbk=demoKey&sid=01#🇯🇵 Tokyo-01`;
        const hy2Line = `hy2${sep}pass@ie.subsinker.test:8443?sni=ie.subsinker.test#pro-爱尔兰-2x`;

        const realPreview = await buildNodePreview(`${vlessLine}\n${hy2Line}`, {
            mode: 'inline',
            includeNodePayloads: true
        });
        const fetchMock = vi.fn(async (url) => {
            if (String(url) === '/api/preview') return Response.json(realPreview);
            return Response.json({ ok: true, synced: false, items: [] });
        });
        const store = new Map();
        const storage = {
            setItem: vi.fn((k, v) => store.set(k, String(v))),
            getItem: vi.fn((k) => (store.has(k) ? store.get(k) : '')),
            removeItem: vi.fn((k) => store.delete(k))
        };
        const fakeWindow = {
            APP_TRANSLATIONS: {},
            PREDEFINED_RULE_SETS: { balanced: [] },
            SubSinkerConverter,
            location: { origin, href: `${origin}/`, search: '' },
            history: { replaceState: vi.fn() },
            dispatchEvent: vi.fn(),
            addEventListener: vi.fn(),
            removeEventListener: vi.fn()
        };
        const run = new Function(
            'window', 'fetch', 'localStorage', 'alert', 'confirm',
            '(' + formLogicFn.toString() + ')(); return window.formData();'
        );
        const data = run(fakeWindow, fetchMock, storage, vi.fn(), vi.fn(() => true));
        data.$watch = () => {};
        data.init();
        data.input = `${vlessLine}\n${hy2Line}`;

        await data.runNodeHealthCheck();
        expect(data.previewData.nodeCount).toBe(2);
        const previewCallsAfterInit = fetchMock.mock.calls.filter(([u]) => String(u) === '/api/preview').length;

        // 1. Block node -> keeps node visible in-place at the exact same row (excluded: true) for strikethrough + '撤销屏蔽'
        data.toggleQuickNodeSearch('🇮🇪 IE');
        expect(data.getFilteredPreviewNodes()).toHaveLength(1);
        const targetNode = { ...data.getFilteredPreviewNodes()[0], removableSingle: false };
        data.excludeNodes = '# 保留用户注释';
        data.excludeSingleNode(targetNode);
        expect(data.previewData.nodeCount).toBe(1);
        expect(data.previewData.excludedCount).toBe(1);
        expect(data.previewData.nodes).toHaveLength(2);
        // Row remains visible in-place even while filtered to '🇮🇪 IE', marked excluded for strikethrough + dark gray + '撤销屏蔽'
        expect(data.getFilteredPreviewNodes()).toHaveLength(1);
        expect(data.getFilteredPreviewNodes()[0].name).toBe('pro-爱尔兰-2x');
        expect(data.getFilteredPreviewNodes()[0].excluded).toBe(true);
        expect(data.isNodeRowExcluded(data.getFilteredPreviewNodes()[0])).toBe(true);
        expect(data.toastActionLabel).toBe('撤销屏蔽');

        // Clicking '撤销屏蔽' directly on the current row restores active state in-place in 0 network requests
        data.excludeSingleNode(data.getFilteredPreviewNodes()[0]);
        expect(data.previewData.nodeCount).toBe(2);
        expect(data.previewData.excludedCount).toBe(0);
        expect(data.getFilteredPreviewNodes()[0].excluded).toBe(false);
        expect(data.isNodeRowExcluded(data.getFilteredPreviewNodes()[0])).toBe(false);
        expect(data.excludeNodes).toBe('# 保留用户注释');

        // Toast undo also restores cleanly
        data.excludeSingleNode(targetNode);
        expect(data.previewData.nodeCount).toBe(1);
        expect(data.getFilteredPreviewNodes()[0].excluded).toBe(true);
        data.triggerToastAction();
        expect(data.previewData.nodeCount).toBe(2);
        expect(data.getFilteredPreviewNodes()[0].excluded).toBe(false);
        data.clearNodeListFilters();
        expect(fetchMock.mock.calls.filter(([u]) => String(u) === '/api/preview').length).toBe(previewCallsAfterInit);

        // 2. Editor inline QR plugin: remote subscription URL + single URI + multi-node YAML block
        data.input = [
            '# @name=主力机场',
            subLine,
            '# @prefix=[原生] ',
            vlessLine,
            'proxies:',
            '  - { name: "🇭🇰 HK-01", type: trojan, server: hk.subsinker.test, port: 443, password: "p1" }',
            '  - { name: "🇸🇬 SG-02", type: ss, server: sg.subsinker.test, port: 8388, cipher: aes-128-gcm, password: "p2" }'
        ].join('\n');

        await data.openEditorSourceQrModal({
            editorId: 'input', index: 1, kind: 'remote', label: '订阅',
            startLine: 2, endLine: 2, directiveStartLine: 1, totalSources: 3
        });
        expect(data.qrModalOpen).toBe(true);
        expect(data.qrModalIsSingleNode).toBe(false);
        expect(data.qrModalTitle).toBe('主力机场');
        expect(data.qrModalUrl).toBe(subLine);
        expect(data.qrSvgHtml).toContain('<svg');

        await data.openEditorSourceQrModal({
            editorId: 'input', index: 2, kind: 'uri', label: '节点',
            startLine: 4, endLine: 4, directiveStartLine: 3, totalSources: 3
        });
        expect(data.qrModalIsSingleNode).toBe(true);
        expect(data.qrModalTitle).toBe('[原生]🇯🇵 Tokyo-01');
        expect(data.qrModalNodeMeta).toContain('VLESS');
        expect(data.qrSvgHtml).toContain('<svg');

        await data.openEditorSourceQrModal({
            editorId: 'input', index: 3, kind: 'yamlBlock', label: 'YAML 块',
            startLine: 5, endLine: 7, directiveStartLine: 5, totalSources: 3
        });
        expect(data.qrModalIsSingleNode).toBe(true);
        expect(data.qrModalNodeList).toHaveLength(2);
        expect(data.qrModalTitle).toBe('🇭🇰 HK-01');
        data.stepQrModalNode(1);
        expect(data.qrModalTitle).toBe('🇸🇬 SG-02');
        expect(data.qrSvgHtml).toContain('<svg');
    });

    it('enforces modular component design with every JSX page, layout, app, and UI component strictly <= 500 lines', () => {
        const srcDir = path.resolve(process.cwd(), 'src');
        const jsxFiles = [];
        const walk = (dir) => {
            for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
                if (ent.name === 'generated') continue;
                const full = path.join(dir, ent.name);
                if (ent.isDirectory()) walk(full);
                else if (ent.isFile() && ent.name.endsWith('.jsx')) jsxFiles.push(full);
            }
        };
        walk(srcDir);
        expect(jsxFiles.length).toBeGreaterThanOrEqual(20);
        for (const file of jsxFiles) {
            const lineCount = fs.readFileSync(file, 'utf8').split(/\r?\n/).length;
            expect(lineCount, `${path.relative(process.cwd(), file)} (${lineCount} lines) exceeds 500 lines`).toBeLessThanOrEqual(500);
        }
    });
});

describe('Backend KV storage deduplication for identical subscriptions & configs', () => {
    it('reuses existing random shortCode and performs zero redundant KV writes when identical subscription link is shortened repeatedly', async () => {
        const kv = new MemoryKVAdapter();
        const putSpy = vi.spyOn(kv, 'put');
        const shortLinks = new ShortLinkService(kv);

        const q1 = '?config=vless%3A%2F%2Fnode.subsinker.test%3A443%23HK&ua=&group_by_country=true';
        const q1Reordered = '?group_by_country=true&ua=&config=vless%3A%2F%2Fnode.subsinker.test%3A443%23HK';

        const firstCode = await shortLinks.createShortLink(q1);
        expect(firstCode).toHaveLength(32);
        const putsAfterFirst = putSpy.mock.calls.length;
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
