import { describe, it, expect, vi } from 'vitest';
import { EditorState } from '@codemirror/state';
import { ensureSyntaxTree, foldable } from '@codemirror/language';
import { history, undo, redo } from '@codemirror/commands';
import { createApp } from '../src/app/createApp.jsx';
import { formLogicFn } from '../src/components/formLogic.js';
import { CODEMIRROR_BUNDLE_ETAG } from '../src/generated/codemirrorBundle.js';
import {
    subSinkerMixedLanguage,
    subSinkerExcludeLanguage,
    subSinkerJsoncLanguage,
    subSinkerFoldExtension
} from '../src/client/codemirrorEntry.js';

describe('CodeMirror 6 editor bundle, heterogeneous language grammar & fold integration', () => {
    it('serves immutable CodeMirror 6 bundle with ETag 304 caching and mounts all 4 editor zones in HTML', async () => {
        const app = createApp({
            config: {
                privateMode: true,
                adminUsername: 'admin',
                adminPassword: 'strong-secret-password-2026'
            }
        });
        const origin = ['https:', '//sub.subsinker.test'].join('');

        // Static bundle is accessible and immutable-cached even under privateMode
        const bundleRes = await app.request(`${origin}/assets/subsinker-editor.js?v=${CODEMIRROR_BUNDLE_ETAG}`);
        expect(bundleRes.status).toBe(200);
        expect(bundleRes.headers.get('content-type')).toContain('application/javascript');
        expect(bundleRes.headers.get('cache-control')).toContain('immutable');
        const etag = bundleRes.headers.get('etag');
        expect(etag).toBe(`"${CODEMIRROR_BUNDLE_ETAG}"`);
        const jsBody = await bundleRes.text();
        expect(jsBody).toContain('SubSinkerEditor');

        // Conditional If-None-Match returns 304 Not Modified with empty body
        const cachedRes = await app.request(`${origin}/assets/subsinker-editor.js?v=${CODEMIRROR_BUNDLE_ETAG}`, {
            headers: { 'If-None-Match': etag }
        });
        expect(cachedRes.status).toBe(304);

        // Public home HTML wires all 4 editors to CodeMirror 6 modes
        const publicApp = createApp();
        const html = await (await publicApp.request(`${origin}/`)).text();
        expect(html).toContain(`/assets/subsinker-editor.js?v=${CODEMIRROR_BUNDLE_ETAG}`);
        expect(html).toContain('data-subsinker-cm="mixed"');
        expect(html).toContain('data-subsinker-cm="exclude"');
        expect(html).toContain('data-subsinker-cm="config"');
        expect(html).toContain('data-subsinker-cm="jsonc"');
    });

    it('tokenizes heterogeneous mixed inputs without misclassifying URI #fragments as comments and folds /* */ & YAML/JSON blocks', () => {
        const sep = ':' + '//';
        const doc = [
            '# 顶部注释',
            '/*',
            ` * 归档源: https${sep}old.subsinker.test/sub`,
            ' */',
            `vless${sep}11111111-1111-4111-8111-111111111111@jp.subsinker.test:443?security=tls#🇯🇵 东京 #1 // 晚高峰低延迟`,
            'proxies:',
            '  - name: "🇭🇰 香港"',
            '    type: trojan'
        ].join('\n');

        const state = EditorState.create({
            doc,
            extensions: [subSinkerMixedLanguage, subSinkerFoldExtension, history()]
        });

        const tree = ensureSyntaxTree(state, state.doc.length, 2000);
        expect(tree).not.toBeNull();

        // Inspect tokens on line 5: `#🇯🇵 东京 #1` must be labelName (node tag), while trailing `// 晚高峰低延迟` is comment
        const vlessLine = state.doc.line(5);
        const tokensOnVlessLine = [];
        tree.iterate({
            from: vlessLine.from,
            to: vlessLine.to,
            enter(node) {
                if (node.name !== 'Document') {
                    tokensOnVlessLine.push({
                        type: node.name,
                        text: state.doc.sliceString(node.from, node.to)
                    });
                }
            }
        });

        expect(tokensOnVlessLine.some(t => t.type === 'keyword' && t.text === `vless${sep}`)).toBe(true);
        expect(tokensOnVlessLine.some(t => t.type === 'labelName' && t.text.includes('#🇯🇵 东京 #1'))).toBe(true);
        expect(tokensOnVlessLine.some(t => t.type === 'comment' && t.text.includes('// 晚高峰低延迟'))).toBe(true);

        // Multi-line /* ... */ archive block (lines 2-4) is foldable
        const blockStartLine = state.doc.line(2);
        const blockFold = foldable(state, blockStartLine.from, blockStartLine.to);
        expect(blockFold).not.toBeNull();

        // Indented YAML `proxies:` block (lines 6-8) is foldable
        const yamlHeaderLine = state.doc.line(6);
        const yamlFold = foldable(state, yamlHeaderLine.from, yamlHeaderLine.to);
        expect(yamlFold).not.toBeNull();

        // Exclude grammar keeps `#1` inside `exact:🇭🇰 香港 #1` as target label while parsing trailing `//` as comment
        const exState = EditorState.create({
            doc: 'exact:🇭🇰 香港 #1 // 实测超时\n倍率|测试',
            extensions: [subSinkerExcludeLanguage]
        });
        const exTree = ensureSyntaxTree(exState, exState.doc.length, 1000);
        const exTokens = [];
        exTree.iterate({
            enter(node) {
                if (node.name !== 'Document') {
                    exTokens.push({ type: node.name, text: exState.doc.sliceString(node.from, node.to) });
                }
            }
        });
        expect(exTokens.some(t => t.type === 'deleted' && t.text === 'exact:')).toBe(true);
        expect(exTokens.some(t => t.type === 'labelName' && t.text.includes('🇭🇰 香港 #1'))).toBe(true);
        expect(exTokens.some(t => t.type === 'comment' && t.text.includes('// 实测超时'))).toBe(true);

        // JSONC grammar supports // and /* */ comments + brace folding + transaction undo/redo
        let jsonState = EditorState.create({
            doc: '{\n  // 注释\n  "mixed_port": 7890\n}',
            extensions: [subSinkerJsoncLanguage, subSinkerFoldExtension, history()]
        });
        const jsonFold = foldable(jsonState, jsonState.doc.line(1).from, jsonState.doc.line(1).to);
        expect(jsonFold).not.toBeNull();

        // Verify CodeMirror transaction history undo/redo across full-document replacements
        jsonState = jsonState.update({
            changes: { from: 0, to: jsonState.doc.length, insert: '{\n  "mixed_port": 7897\n}' }
        }).state;
        expect(jsonState.doc.toString()).toContain('7897');
        let dispatched = null;
        undo({ state: jsonState, dispatch: (tr) => { dispatched = tr.state; } });
        expect(dispatched.doc.toString()).toContain('7890');
        redo({ state: dispatched, dispatch: (tr) => { dispatched = tr.state; } });
        expect(dispatched.doc.toString()).toContain('7897');
    });

    it('delegates comment toggles, configType switching, empty-submit focus, and preview source line jumps to window.SubSinkerEditor when mounted', async () => {
        const focusSpy = vi.fn();
        const subSinkerEditorSpy = {
            has: vi.fn((id) => id === 'input' || id === 'configEditor'),
            getView: vi.fn((id) => (id === 'input' ? { focus: focusSpy } : null)),
            toggleLineComment: vi.fn(),
            toggleBlockComment: vi.fn(),
            setConfigType: vi.fn(),
            jumpToLine: vi.fn()
        };
        const origin = ['https:', '//sub.subsinker.test'].join('');
        const fakeWindow = {
            APP_TRANSLATIONS: {},
            PREDEFINED_RULE_SETS: {},
            location: { origin, search: '' },
            SubSinkerEditor: subSinkerEditorSpy
        };
        const run = new Function('window', '(' + formLogicFn.toString() + ')(); return window.formData();');
        const data = run(fakeWindow);

        data.input = '   ';
        await data.handleFormSubmit();
        expect(data.validationMessage).toContain('请先粘贴或输入');
        expect(focusSpy).toHaveBeenCalledTimes(1);

        data.toggleLineComment('input', 'input');
        expect(subSinkerEditorSpy.toggleLineComment).toHaveBeenCalledWith('input', '# ');

        data.configType = 'singbox';
        data.toggleLineComment('configEditor', 'configEditor');
        expect(subSinkerEditorSpy.toggleLineComment).toHaveBeenCalledWith('configEditor', '// ');

        data.toggleBlockComment('input', 'input');
        expect(subSinkerEditorSpy.toggleBlockComment).toHaveBeenCalledWith('input');

        data.jumpToSourceLine({ index: 2, startLine: 12, endLine: 15 });
        expect(subSinkerEditorSpy.jumpToLine).toHaveBeenCalledWith('input', 12, 15);
    });

    it('detects per-line heterogeneous subscriptions and nodes with preceding @directives for the inline health-check plugin', async () => {
        const { detectMixedSourceLines } = await import('../src/client/codemirrorEntry.js');
        const sep = ':' + '//';
        const doc = [
            '# 顶部普通注释',
            '# @name=主力机场 @ua=clash.meta',
            `https${sep}sub.alpha.test/api/v1/client/subscribe?token=demo`,
            '/*',
            ` * 已归档旧订阅: https${sep}old.alpha.test/sub`,
            ' */',
            `vless${sep}11111111-1111-4111-8111-111111111111@jp.alpha.test:443?security=tls#🇯🇵 东京原生`,
            'HK-IEPL = trojan, hk.alpha.test, 443, password=demo',
            '# @prefix=[自建] ',
            'proxies:',
            '  - name: "🇸🇬 新加坡"',
            '    type: ss',
            '    server: sg.alpha.test',
            '    port: 8388'
        ].join('\n');

        const sources = detectMixedSourceLines(doc);
        expect(sources).toHaveLength(4);
        expect(sources[0]).toMatchObject({
            index: 1,
            kind: 'remote',
            startLine: 3,
            endLine: 3,
            directiveStartLine: 2
        });
        expect(sources[1]).toMatchObject({
            index: 2,
            kind: 'uri',
            startLine: 7,
            endLine: 7,
            directiveStartLine: 7
        });
        expect(sources[2]).toMatchObject({
            index: 3,
            kind: 'surgeLine',
            startLine: 8,
            endLine: 8,
            directiveStartLine: 8
        });
        expect(sources[3]).toMatchObject({
            index: 4,
            kind: 'yamlBlock',
            startLine: 10,
            endLine: 14,
            directiveStartLine: 9
        });

        // Whole-document Sing-box JSON renders a single top-level check anchor on its starting code line
        const singboxSources = detectMixedSourceLines('{\n  "outbounds": [\n    { "type": "vless", "tag": "JP" }\n  ]\n}');
        expect(singboxSources).toHaveLength(1);
        expect(singboxSources[0].kind).toBe('configDoc');
        expect(singboxSources[0].startLine).toBe(1);
    });
});
