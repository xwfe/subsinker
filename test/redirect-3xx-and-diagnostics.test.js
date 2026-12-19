import { describe, it, expect, vi, afterEach } from 'vitest';
import { buildNodePreview } from '../src/services/nodePreviewService.js';
import { buildClashProfile, collectInlineProxies } from '../src/profiles/inlineClash.js';
import { formLogicFn } from '../src/components/formLogic.js';

const SEP = [':', '/', '/'].join('');
const buildUri = (scheme, rest) => `${scheme}${SEP}${rest}`;
const makeHost = (...parts) => [...parts, 'cd'].join('.');

function createMemoryStorage() {
    const store = new Map();
    return {
        getItem: (k) => (store.has(k) ? store.get(k) : null),
        setItem: (k, v) => { store.set(k, String(v)); },
        removeItem: (k) => { store.delete(k); },
        clear: () => { store.clear(); }
    };
}

describe('Unified 3xx redirect diagnostics, one-click URL replacement & unambiguous empty-vs-over-limit errors', () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('reports unified 3xx redirect diagnostics (not hardcoded 301/302), protects redacted /api/preview, and exposes safe redirectUrl when includeNodePayloads is true', async () => {
        const oldSub = buildUri('https', `${makeHost('old-sub', 'xdw', 'cc')}/api/v1/sub?token=sec-123`);
        const newSub = buildUri('https', `${makeHost('new-cdn', 'xdw', 'cc')}/api/v2/sub?token=sec-123`);
        const unsafeSub = buildUri('https', `${makeHost('evil-sub', 'xdw', 'cc')}/sub`);
        const loopbackLoc = buildUri('http', '127.0.0.1:8080/internal');

        vi.stubGlobal('fetch', vi.fn(async (reqOrUrl) => {
            const u = typeof reqOrUrl === 'string' ? reqOrUrl : reqOrUrl.url;
            if (u === oldSub) {
                return new Response(null, {
                    status: 301,
                    headers: { Location: newSub }
                });
            }
            if (u === unsafeSub) {
                return new Response(null, {
                    status: 307,
                    headers: { Location: loopbackLoc }
                });
            }
            return new Response('not found', { status: 404 });
        }));

        // 1. Default redacted preview: unified 3xx message + host hint, ZERO secret query leak in redirectUrl
        const redactedInline = await buildNodePreview(oldSub, { mode: 'inline', includeNodePayloads: false });
        expect(redactedInline.sources[0].status).toBe('failed');
        expect(redactedInline.sources[0].reason).toBe('来源触发 3xx 重定向（未自动跟随跳转）');
        expect(redactedInline.sources[0].isRedirect3xx).toBe(true);
        expect(redactedInline.sources[0].redirectHostHint).toBe(`${makeHost('new-cdn', 'xdw', 'cc')}/api/v2/sub`);
        expect(redactedInline.sources[0].redirectUrl).toBeUndefined();
        expect(JSON.stringify(redactedInline)).not.toContain('sec-123');

        // 2. Workbench preview (includeNodePayloads: true): provides verified public HTTPS redirectUrl for 1-click replacement
        const richInline = await buildNodePreview(oldSub, { mode: 'inline', includeNodePayloads: true });
        expect(richInline.sources[0].isRedirect3xx).toBe(true);
        expect(richInline.sources[0].redirectUrl).toBe(newSub);

        // 3. Custom mode with @redirect=manual also reports unified 3xx + redirectUrl
        const richCustom = await buildNodePreview(`${oldSub} # @redirect=manual`, { mode: 'custom', includeNodePayloads: true });
        expect(richCustom.sources[0].reason).toBe('来源触发 3xx 重定向（未自动跟随跳转）');
        expect(richCustom.sources[0].isRedirect3xx).toBe(true);
        expect(richCustom.sources[0].redirectUrl).toBe(newSub);

        // 4. Unsafe SSRF redirect target reports explicit unsafe 3xx warning and NEVER exposes redirectUrl
        const unsafePreview = await buildNodePreview(unsafeSub, { mode: 'inline', includeNodePayloads: true });
        expect(unsafePreview.sources[0].reason).toBe('来源触发 3xx 重定向，但目标非安全公网 HTTPS 地址');
        expect(unsafePreview.sources[0].isRedirect3xx).toBe(true);
        expect(unsafePreview.sources[0].redirectUrl).toBeUndefined();
    });

    it('clearly distinguishes empty (0 nodes) vs over-limit (>4000 nodes) vs remote-source-count limit across inline and custom modes', async () => {
        const emptySub = buildUri('https', `${makeHost('empty', 'xdw', 'cc')}/sub`);
        const hugeSub = buildUri('https', `${makeHost('huge', 'xdw', 'cc')}/sub`);
        const sampleNode = (i) => buildUri('ss', `YWVzLTI1Ni1nY206cGFzcw@198.51.100.10:${10000 + (i % 50000)}#Node_${i}`);
        const overLimitBody = Array.from({ length: 4001 }, (_, i) => sampleNode(i)).join('\n');

        vi.stubGlobal('fetch', vi.fn(async (reqOrUrl) => {
            const u = typeof reqOrUrl === 'string' ? reqOrUrl : reqOrUrl.url;
            if (u === emptySub) return new Response('proxies: []\n', { status: 200 });
            if (u === hugeSub) return new Response(overLimitBody, { status: 200 });
            return new Response('', { status: 200 });
        }));

        // Inline mode: empty vs >4000 nodes
        const inlineEmpty = await buildNodePreview(emptySub, { mode: 'inline' });
        expect(inlineEmpty.sources[0].reason).toBe('来源未返回任何节点（响应为空或订阅已失效）。');
        expect(inlineEmpty.sources[0].reason).not.toContain('超限');

        const inlineHuge = await buildNodePreview(hugeSub, { mode: 'inline' });
        expect(inlineHuge.sources[0].reason).toBe('来源单源节点数量超限（共 4001 个，上限 4000 个）。');
        expect(inlineHuge.sources[0].reason).not.toContain('无节点');

        // Custom mode: empty vs >4000 nodes
        const customEmpty = await buildNodePreview(emptySub, { mode: 'custom' });
        expect(customEmpty.sources[0].reason).toBe('来源未返回任何节点（响应为空或订阅已失效）。');

        const customHuge = await buildNodePreview(hugeSub, { mode: 'custom' });
        expect(customHuge.sources[0].reason).toBe('来源单源节点数量超限（共 4001 个，上限 4000 个）。');

        // Remote source count > 24 gives specific remote-source count message
        const twentyFiveRemotes = Array.from({ length: 25 }, (_, i) =>
            buildUri('https', `${makeHost(`s${i}`, 'xdw', 'cc')}/sub`)
        ).join('\n');
        await expect(collectInlineProxies(twentyFiveRemotes)).rejects.toThrow('远程订阅源数量超限（当前 25 个，上限 24 个）。');

        // Direct empty YAML reports unambiguous empty reason in preview and rejects profile build
        const directEmptyPreview = await buildNodePreview('proxies: []', { mode: 'inline' });
        expect(directEmptyPreview.sources[0].reason).toBe('来源未返回任何节点（响应为空或订阅已失效）。');
        await expect(buildClashProfile('proxies: []', 'inline')).rejects.toThrow('没有可用节点');
    });

    it('replaces 3xx source URL in one click, comments out old URL in place, preserves @directives, and refreshes preview', async () => {
        const prevWindow = globalThis.window;
        const prevLocalStorage = globalThis.localStorage;
        const memStorage = createMemoryStorage();

        try {
            globalThis.localStorage = memStorage;
            const oldUrl = buildUri('https', `${makeHost('legacy', 'xdw', 'cc')}/sub?token=t1`);
            const newUrl = buildUri('https', `${makeHost('fresh', 'xdw', 'cc')}/sub?token=t1`);
            const healthyNode = buildUri('trojan', 'pw@198.51.100.88:443?sni=jp-edge#JP_Fresh_01');

            globalThis.window = {
                location: { origin: buildUri('https', makeHost('c', 'xdw', 'cc')), pathname: '/', search: '' },
                history: { pushState: vi.fn(), replaceState: vi.fn() },
                addEventListener: vi.fn(),
                dispatchEvent: vi.fn(),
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
                PREDEFINED_RULE_SETS: { balanced: ['ads'] }
            };

            const previewBodies = [];
            vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init = {}) => {
                if (String(url) === '/api/preview') {
                    const body = JSON.parse(init.body);
                    previewBodies.push(body);
                    const previewRes = await buildNodePreview(body.config, {
                        mode: 'inline',
                        includeNodePayloads: true
                    });
                    return new Response(JSON.stringify(previewRes), {
                        status: 200,
                        headers: { 'Content-Type': 'application/json' }
                    });
                }
                const targetUrl = typeof url === 'string' ? url : url.url;
                if (targetUrl === oldUrl) {
                    return new Response(null, { status: 308, headers: { Location: newUrl } });
                }
                if (targetUrl === newUrl) {
                    return new Response(`${healthyNode}\n`, { status: 200 });
                }
                return new Response('', { status: 404 });
            });

            formLogicFn();
            const vm = globalThis.window.formData();
            vm.$watch = vi.fn();
            vm.scrollToOutput = vi.fn();
            vm.clashMode = 'inline';
            vm.input = [
                '# 主力机场备注',
                `${oldUrl} # @ua=ClashParty/1.7.0 原大阪入口`
            ].join('\n');

            // 1. Initial health check detects 3xx (HTTP 308) and populates redirectUrl on raw line 2
            await vm.previewNodes();
            expect(vm.previewData.sources[0].status).toBe('failed');
            expect(vm.previewData.sources[0].isRedirect3xx).toBe(true);
            expect(vm.previewData.sources[0].redirectUrl).toBe(newUrl);
            expect(vm.previewData.sources[0].startLine).toBe(2);

            // 2. Click "一键替换为新地址": comments out old URL, carries @ua onto new URL, and auto-refreshes preview!
            const ok = await vm.replaceSourceWithRedirectUrl(vm.previewData.sources[0]);
            expect(ok).toBe(true);

            const updatedLines = vm.input.split('\n');
            expect(updatedLines[0]).toBe('# 主力机场备注');
            expect(updatedLines[1]).toContain('# [已替换 3xx 旧地址]');
            expect(updatedLines[1]).toContain(oldUrl);
            expect(updatedLines[1]).toContain('原大阪入口');
            expect(updatedLines[1]).not.toContain('@ua=');
            expect(updatedLines[2]).toBe(`${newUrl} # @ua=ClashParty/1.7.0`);

            // Second /api/preview call automatically stripped the commented-out old URL and succeeded with 1 healthy node!
            expect(previewBodies[1].config).not.toContain(oldUrl);
            expect(previewBodies[1].config).toContain(newUrl);
            expect(previewBodies[1].config).toContain('@ua=ClashParty/1.7.0');
            expect(vm.previewData.sources[0].status).toBe('ok');
            expect(vm.previewData.nodeCount).toBe(1);
        } finally {
            globalThis.window = prevWindow;
            globalThis.localStorage = prevLocalStorage;
        }
    });
});
