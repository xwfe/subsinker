import { describe, it, expect, vi, afterEach } from 'vitest';
import {
    compactMixedInputWithLineMap,
    compactMixedInput,
    compactExcludeRules
} from '../src/utils/commentProcessor.js';
import { SnapshotHistoryService } from '../src/services/snapshotHistoryService.js';
import { MemoryKVAdapter } from '../src/adapters/kv/memoryKv.js';
import { formLogicFn } from '../src/components/formLogic.js';

const SEP = [':', '/', '/'].join('');
const buildUri = (scheme, rest) => `${scheme}${SEP}${rest}`;
const APP_HOST = ['c', 'xdw', 'cc', 'cd'].join('.');

function createMemoryStorage() {
    const store = new Map();
    return {
        getItem: (k) => (store.has(k) ? store.get(k) : null),
        setItem: (k, v) => { store.set(k, String(v)); },
        removeItem: (k) => { store.delete(k); },
        clear: () => { store.clear(); }
    };
}

describe('Extreme comment/whitespace compaction & comment-insensitive change detection', () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('strips all prose comments, commented-out nodes, blank lines, and orphaned @directives while preserving active @directives, minifying JSONC, and building an exact lineMap', () => {
        const subA = buildUri('https', 'sub-a.test/api?token=live-a');
        const deadSub = buildUri('https', 'expired-dead.test/api?token=secret-old-999');
        const nodeB = buildUri('trojan', 'pass-b@198.51.100.21:443?sni=tw-node#TW_01');

        const rawMessy = [
            '# =====================================',           // L1
            '# 个人主力订阅备注（每月 500G）',                    // L2
            '',                                                  // L3
            '# @ua=auto-retry   // 这个孤立指令下面有空行应被丢弃', // L4
            '',                                                  // L5 (blank resets L4!)
            '# @ua=ClashParty/1.7.0 // 仅保留 @ua 指令剥离中文备注', // L6
            '# 这一行是纯废话备注但不能打断上面的 @ua 绑定',       // L7
            `  ${subA}   # 行尾主力机场备注  `,                  // L8
            '/*',                                                // L9
            ` * 归档停用源：${deadSub}`,                         // L10
            ' * # @prefix="[DEAD] "',                            // L11
            ' */',                                               // L12
            `${nodeB} // @prefix="[落地] " 自建落地行尾废话`,     // L13
            '// 尾部纯注释',                                     // L14
            '# @ua=dangling-eof'                                 // L15 (dangling EOF directive)
        ].join('\n');

        const { compacted, lineMap } = compactMixedInputWithLineMap(rawMessy);
        expect(compacted).not.toContain('个人主力订阅备注');
        expect(compacted).not.toContain('secret-old-999');
        expect(compacted).not.toContain('auto-retry');
        expect(compacted).not.toContain('dangling-eof');
        expect(compacted).not.toContain('自建落地行尾废话');

        expect(compacted.split('\n')).toEqual([
            '# @ua=ClashParty/1.7.0',
            subA,
            '# @prefix="[落地] "',
            nodeB
        ]);
        // Line 2 of compacted payload (subA) maps to raw line 8; Line 4 (nodeB) maps to raw line 13
        expect(lineMap[1]).toEqual({ startLine: 8, endLine: 8 });
        expect(lineMap[3]).toEqual({ startLine: 13, endLine: 13 });

        // Whole-document Sing-Box JSONC minifies to a single compact line with 0 comments/whitespace
        const messyJsonc = [
            '// 顶部注释',
            '{',
            '  /* 块注释 */',
            '  "outbounds": [',
            '    { "type": "socks", "tag": "Socks-01", "server": "198.51.100.30", "server_port": 1080, }, // 尾随逗号',
            '  ]',
            '}'
        ].join('\n');
        const jsonCompacted = compactMixedInputWithLineMap(messyJsonc);
        expect(jsonCompacted.compacted).toBe('{"outbounds":[{"type":"socks","tag":"Socks-01","server":"198.51.100.30","server_port":1080}]}');
        expect(jsonCompacted.lineMap).toEqual([{ startLine: 2, endLine: 7 }]);

        // Exclude rules strip comments, blank lines, and duplicate rules
        const rawExclude = [
            '# 排除规则备注',
            '  倍率|测试  // 行尾说明',
            '/* 暂不排除香港',
            '香港',
            '*/',
            '',
            '倍率|测试',
            'exact:到期提示 #1 // 精确匹配'
        ].join('\n');
        expect(compactExcludeRules(rawExclude)).toBe('倍率|测试\nexact:到期提示 #1');
    });

    it('sends ultra-compacted payloads to Worker, remaps preview line numbers back to raw editor lines, and ignores comment-only edits across all watchers', async () => {
        const prevWindow = globalThis.window;
        const prevLocalStorage = globalThis.localStorage;
        const memStorage = createMemoryStorage();

        try {
            globalThis.localStorage = memStorage;
            const watchers = new Map();
            const capturedRequests = [];

            const node1 = buildUri('trojan', 'p1@198.51.100.41:443?sni=n1#HK_01');
            const node2 = buildUri('ss', 'YWVzLTI1Ni1nY206cDJwMg@198.51.100.42:8388#JP_02');
            const deadCommented = buildUri('https', 'old-secret.test/sub?token=never-send-to-worker');

            globalThis.window = {
                location: { origin: buildUri('https', APP_HOST), pathname: '/', search: '' },
                history: { pushState: vi.fn(), replaceState: vi.fn() },
                addEventListener: vi.fn(),
                dispatchEvent: vi.fn(),
                SubSinkerEditor: {
                    has: () => true,
                    jumpToLine: vi.fn(),
                    setConfigType: vi.fn(),
                    setMode: vi.fn(),
                    refreshAllMeasures: vi.fn()
                },
                SubSinkerConverter: {
                    convert: vi.fn(async (txt) => ({
                        ok: true,
                        detectedFormat: 'URI',
                        totalParsed: 1,
                        exportedCount: 1,
                        remoteUrlCount: 0,
                        skippedNodes: [],
                        output: `proxies:\n  - name: demo # len=${txt.length}`
                    }))
                },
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

            vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init = {}) => {
                const urlStr = String(url);
                const bodyObj = init.body ? JSON.parse(init.body) : null;
                capturedRequests.push({ url: urlStr, body: bodyObj });

                if (urlStr === '/api/preview') {
                    // Worker receives ONLY the 2 compacted lines (lines 1 and 2 in compact payload!)
                    return new Response(JSON.stringify({
                        mode: 'custom',
                        nodeCount: 2,
                        sources: [
                            {
                                index: 1,
                                kind: 'uri',
                                status: 'ok',
                                startLine: 1,
                                endLine: 1,
                                nodeCount: 1,
                                nodes: [{ name: 'HK_01', protocol: 'TROJAN', startLine: 1, endLine: 1, sourceIndex: 1, nodePayload: { origName: 'HK_01', shareUri: node1 } }]
                            },
                            {
                                index: 2,
                                kind: 'uri',
                                status: 'ok',
                                startLine: 2,
                                endLine: 2,
                                nodeCount: 1,
                                nodes: [{ name: 'JP_02', protocol: 'SS', startLine: 2, endLine: 2, sourceIndex: 2, nodePayload: { origName: 'JP_02', shareUri: node2 } }]
                            }
                        ],
                        nodes: [
                            { name: 'HK_01', protocol: 'TROJAN', startLine: 1, endLine: 1, sourceIndex: 1, nodePayload: { origName: 'HK_01', shareUri: node1 } },
                            { name: 'JP_02', protocol: 'SS', startLine: 2, endLine: 2, sourceIndex: 2, nodePayload: { origName: 'JP_02', shareUri: node2 } }
                        ],
                        protocolCounts: { TROJAN: 1, SS: 1 },
                        regionCounts: { 香港: 1, 日本: 1 },
                        warnings: []
                    }), { status: 200, headers: { 'Content-Type': 'application/json' } });
                }
                if (urlStr.endsWith('/shorten-v2')) {
                    return new Response('fixed_short_code_1234567890abcdef', { status: 200 });
                }
                if (urlStr === '/api/snapshots') {
                    return new Response(JSON.stringify({ item: { id: 'snap_1', createdAt: Date.now() } }), {
                        status: 200,
                        headers: { 'Content-Type': 'application/json' }
                    });
                }
                return new Response('{}', { status: 200 });
            });

            formLogicFn();
            const vm = globalThis.window.formData();
            vm.$watch = (prop, cb) => { watchers.set(prop, cb); };
            vm.scrollToOutput = vi.fn();
            vm.init();

            // Set initial messy commented input (node1 is on raw line 5, node2 is on raw line 9)
            vm.input = [
                '# 顶部备注 1',
                '/*',
                ` * ${deadCommented}`,
                ' */',
                `${node1} // 香港主力`,
                '',
                '; 中间分隔注释',
                '// 第二节点说明',
                `${node2} /* 日本备用 */`
            ].join('\n');
            vm.excludeNodes = '# 屏蔽列表备注\n  测试|倍率  // 说明\n\n';
            watchers.get('input')(vm.input);
            watchers.get('excludeNodes')(vm.excludeNodes);

            // 1. Run previewNodes -> Worker receives ONLY compacted 2-line config & compacted 1-line exclude
            await vm.previewNodes();
            const previewCall = capturedRequests.find(r => r.url === '/api/preview');
            expect(previewCall.body.config).toBe(`${node1}\n${node2}`);
            expect(previewCall.body.config).not.toContain('never-send-to-worker');
            expect(previewCall.body.exclude).toBe('测试|倍率');

            // Preview startLine/endLine are accurately mapped back to raw lines 5 and 9!
            expect(vm.previewData.sources[0].startLine).toBe(5);
            expect(vm.previewData.sources[1].startLine).toBe(9);

            // 2. Generate links & shorten -> URL contains ONLY compacted config & exclude (zero comments!)
            await vm.submitForm();
            await vm.shortenLinks(true);
            const generatedClashUrl = new URL(vm.generatedLinks.clash);
            expect(generatedClashUrl.searchParams.get('config')).toBe(`${node1}\n${node2}`);
            expect(generatedClashUrl.searchParams.get('exclude')).toBe('测试|倍率');
            expect(vm.shortenedLinks.clash).toContain('/c/fixed_short_code_1234567890abcdef');

            // Meanwhile, Operation History POST /api/snapshots received the FULL raw commented text for restore!
            const snapshotCall = capturedRequests.find(r => r.url === '/api/snapshots' && r.body);
            expect(snapshotCall.body.input).toContain('# 顶部备注 1');
            expect(snapshotCall.body.input).toContain(deadCommented);
            expect(snapshotCall.body.config.excludeNodes).toContain('# 屏蔽列表备注');

            // 3. Insert 3 new comment lines at the very top of input + edit comments in excludeNodes & configEditor:
            //    - previewStale MUST stay false
            //    - linksStale MUST stay false
            //    - shortenedLinks MUST stay intact (not nulled!)
            //    - previewData.sources[*].startLine shifts automatically from (5, 9) -> (8, 12)!
            vm.nodeDelayMap = { HK_01: 42 };
            vm.input = `# 新增第一行注释\n// 新增第二行注释\n\n${vm.input}\n# 末尾补充备忘`;
            watchers.get('input')(vm.input);

            vm.excludeNodes = `${vm.excludeNodes}\n# 再加一行排除备注\n/* 块注释 */`;
            watchers.get('excludeNodes')(vm.excludeNodes);

            vm.configValidationState = 'valid';
            vm.configValidationMessage = 'JSON 有效';
            vm.configEditor = '{\n  "log": { "level": "info" }\n}';
            watchers.get('configEditor')(vm.configEditor);
            vm.configValidationState = 'valid';
            // Add comments to configEditor -> validation state must NOT reset!
            vm.configEditor = '// 新增 JSONC 顶栏注释\n{\n  /* 日志级别 */\n  "log": { "level": "info" }\n}\n';
            watchers.get('configEditor')(vm.configEditor);

            expect(vm.previewStale).toBe(false);
            expect(vm.linksStale).toBe(false);
            expect(vm.shortenedLinks).not.toBeNull();
            expect(vm.nodeDelayMap).toEqual({ HK_01: 42 });
            expect(vm.configValidationState).toBe('valid');
            expect(vm.previewData.sources[0].startLine).toBe(8);
            expect(vm.previewData.sources[1].startLine).toBe(12);

            // Offline converter watcher also ignores pure comment edits
            vm.converterInput = node1;
            await vm.runOfflineConvert();
            const convertCallsBefore = globalThis.window.SubSinkerConverter.convert.mock.calls.length;
            vm.converterInput = `# 离线转换备注\n${node1} // 行尾说明`;
            watchers.get('converterInput')(vm.converterInput);
            expect(globalThis.window.SubSinkerConverter.convert.mock.calls.length).toBe(convertCallsBefore);
        } finally {
            globalThis.window = prevWindow;
            globalThis.localStorage = prevLocalStorage;
        }
    });

    it('deduplicates Operation History across comment edits while updating compressed raw comments for lossless restore', async () => {
        const kv = new MemoryKVAdapter();
        const svc = new SnapshotHistoryService(kv);
        const node = buildUri('trojan', 'secret@198.51.100.55:443#Node_A');

        const first = await svc.saveConversionSnapshot({
            kind: 'convert',
            input: `# 初版备注\n${node}`,
            config: { clashMode: 'custom', excludeNodes: '# 初版排除备注\n倍率' },
            linkTargets: ['clash', 'singbox']
        });

        const secondWithUpdatedComments = await svc.saveConversionSnapshot({
            kind: 'convert',
            input: `# 二版详细备注\n/* 补充说明 */\n${node} // 行尾备注`,
            config: { clashMode: 'custom', excludeNodes: '# 二版排除备注\n倍率 // 保持不变' },
            linkTargets: ['clash', 'singbox']
        });

        // Same effective subscription -> reuses exact same snapshot ID (zero duplicate history entries!)
        expect(secondWithUpdatedComments.id).toBe(first.id);
        const list = await svc.listSnapshots();
        expect(list).toHaveLength(1);

        // Restoring that snapshot recovers the latest raw comments verbatim!
        const detail = await svc.getSnapshot(first.id);
        expect(detail.payload.input).toContain('# 二版详细备注');
        expect(detail.payload.input).toContain('/* 补充说明 */');
        expect(detail.payload.config.excludeNodes).toContain('# 二版排除备注');
    });
});
