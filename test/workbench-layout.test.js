import { describe, it, expect, vi } from 'vitest';
import { createApp } from '../src/app/createApp.jsx';
import { formLogicFn } from '../src/components/formLogic.js';

describe('Workbench layout hierarchy & output dock UX', () => {
    it('places global tools in header, primary actions in input card, output dock right below input, and optional settings after output', async () => {
        const app = createApp();
        const origin = ['https:', '//sub.xuker.test'].join('');
        const res = await app.request(`${origin}/`);
        expect(res.status).toBe(200);
        const html = await res.text();

        const headerSnapIdx = html.indexOf('操作快照');
        const headerClashIdx = html.indexOf('本地 Clash');
        const primaryCardIdx = html.indexOf('id="primary-workbench-card"');
        const inputEditorIdx = html.indexOf('id="input"');
        const modeSelectIdx = html.indexOf('id="clash-mode"');
        const outputDockIdx = html.indexOf('id="workbench-output"');
        const resultsIdx = html.indexOf('id="subscription-results"');
        const previewPanelIdx = html.indexOf('id="node-preview-panel"');
        const optionalCardIdx = html.indexOf('id="optional-settings-card"');

        expect(headerSnapIdx).toBeGreaterThan(-1);
        expect(headerClashIdx).toBeGreaterThan(-1);
        expect(primaryCardIdx).toBeGreaterThan(-1);
        expect(outputDockIdx).toBeGreaterThan(-1);
        expect(optionalCardIdx).toBeGreaterThan(-1);

        // 1. Global tools are in the top workbench header, before the input form card
        expect(headerSnapIdx).toBeLessThan(primaryCardIdx);
        expect(headerClashIdx).toBeLessThan(primaryCardIdx);

        // 2. Input editor and inline mode/convert controls live inside the primary card before output
        expect(primaryCardIdx).toBeLessThan(inputEditorIdx);
        expect(inputEditorIdx).toBeLessThan(modeSelectIdx);
        expect(modeSelectIdx).toBeLessThan(outputDockIdx);

        // 3. Output dock (links + node preview) sits IMMEDIATELY below primary card, BEFORE optional settings
        expect(outputDockIdx).toBeLessThan(resultsIdx);
        expect(resultsIdx).toBeLessThan(previewPanelIdx);
        expect(previewPanelIdx).toBeLessThan(optionalCardIdx);

        // 4. Optional customization section explicitly badges smart defaults and provides in-place apply action
        expect(html).toContain('可选 · 默认已启用最优策略');
        expect(html).toContain('套用改动并刷新链接');
    });

    it('switches active output tab between preview and links and tracks stale link state on optional setting updates', async () => {
        const origin = ['https:', '//sub.xuker.test'].join('');
        const sep = ':' + '//';
        const sampleNode = `vless${sep}11111111-1111-4111-8111-111111111111@node.xuker.test:443#Tokyo`;

        const fetchMock = vi.fn(async (url) => {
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
                return Response.json({ ok: true, synced: false }, { status: 503 });
            }
            return new Response('not found', { status: 404 });
        });

        const storage = { setItem: vi.fn(), getItem: vi.fn(() => ''), removeItem: vi.fn() };
        const fakeWindow = { APP_TRANSLATIONS: {}, PREDEFINED_RULE_SETS: { balanced: ['AI Services'] }, location: { origin, search: '' } };
        const run = new Function('window', 'fetch', 'localStorage', 'alert', '(' + formLogicFn.toString() + ')(); return window.formData();');
        const data = run(fakeWindow, fetchMock, storage, vi.fn());

        data.input = sampleNode;

        // Running node preview focuses the preview tab
        await data.previewNodes();
        expect(data.getActiveOutputTab()).toBe('preview');
        expect(data.previewData.nodeCount).toBe(1);

        // Generating subscription links switches the dock to the links tab with fresh state
        await data.submitForm();
        expect(data.getActiveOutputTab()).toBe('links');
        expect(data.linksStale).toBe(false);
        expect(data.generatedLinks.clash).toContain('/clash?');

        // User can toggle back to preview tab while both panels are loaded
        data.outputTab = 'preview';
        expect(data.getActiveOutputTab()).toBe('preview');
        data.outputTab = 'links';
        expect(data.getActiveOutputTab()).toBe('links');

        // Publishing a short link then modifying an optional setting marks links stale without collapsing the panel
        await data.shortenLinks();
        expect(data.shortenedLinks.clash).toContain('/c/');
        data.groupByCountry = true;
        data.markLinksStale();
        expect(data.linksStale).toBe(true);
        expect(data.generatedLinks).not.toBeNull();
        expect(data.shortenedLinks).toBeNull();

        // Refreshing links incorporates the new setting and clears linksStale
        await data.submitForm();
        expect(data.linksStale).toBe(false);
        expect(data.generatedLinks.clash).toContain('group_by_country=true');
    });
});
