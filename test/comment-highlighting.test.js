import { describe, it, expect } from 'vitest';
import { scanLinesWithComments, stripCommentsPreservingLines, stripJsoncComments } from '../src/utils/commentProcessor.js';
import { splitMixedInput } from '../src/parsers/mixedInputParser.js';
import { parseSubscriptionContent } from '../src/parsers/subscription/subscriptionContentParser.js';
import { compileNodeExcludeMatcher } from '../src/builders/helpers/proxyHelpers.js';
import { buildClashProfile } from '../src/profiles/inlineClash.js';
import { buildNodePreview, buildMergedUriList } from '../src/services/nodePreviewService.js';
import { ClashConfigBuilder } from '../src/builders/ClashConfigBuilder.js';
import { ConfigStorageService } from '../src/services/configStorageService.js';
import { MemoryKVAdapter } from '../src/adapters/kv/memoryKv.js';
import { formLogicFn } from '../src/components/formLogic.js';

const sep = ':' + '//';
const u = (scheme, rest) => scheme + sep + rest;

describe('Traditional single-line & multi-line comments and syntax highlighting', () => {
    it('strips #, //, ;, trailing comments, and /* ... */ multi-line comments while preserving exact 1-to-1 line numbers', () => {
        const uuid = '11111111-1111-4111-8111-111111111111';
        const raw = [
            '# 顶部单行井号注释',
            '// 顶部双斜杠单行注释',
            '; 顶部 INI 分号注释',
            '/*',
            ` * 归档停用订阅：${u('https', 'expired.example.com/sub?token=old')}`,
            ` * ${u('vless', `${uuid}@old.example.com:443#OldNode`)}`,
            ' */',
            `/* 启用 */ ${u('https', 'live.example.com/api/v1/subscribe?token=abc')} // 主力机场`,
            `${u('https', 'backup.example.com/sub?token=def')}   # 备用机场`,
            `${u('vless', `${uuid}@jp.example.com:443?security=tls#${encodeURIComponent("🇯🇵 Bing's 东京 #1")}`)} // 自建搬瓦工`,
            `${u('ss', `YWVzLTI1Ni1nY206cGFzcw@hk.example.com:8388/?plugin=obfs-local;obfs=tls;obfs-host=bing.com#${encodeURIComponent('🇭🇰 香港 SIP002')}`)} /* IPLC 专线 */`
        ].join('\n');

        const stripped = stripCommentsPreservingLines(raw);
        const rawLines = raw.split('\n');
        const strippedLines = stripped.split('\n');

        expect(strippedLines).toHaveLength(rawLines.length);
        expect(strippedLines.slice(0, 7).every(l => l === '')).toBe(true);
        expect(strippedLines[7]).toBe(u('https', 'live.example.com/api/v1/subscribe?token=abc'));
        expect(strippedLines[8]).toBe(u('https', 'backup.example.com/sub?token=def'));
        expect(strippedLines[9]).toBe(u('vless', `${uuid}@jp.example.com:443?security=tls#${encodeURIComponent("🇯🇵 Bing's 东京 #1")}`));
        expect(strippedLines[10]).toBe(u('ss', `YWVzLTI1Ni1nY206cGFzcw@hk.example.com:8388/?plugin=obfs-local;obfs=tls;obfs-host=bing.com#${encodeURIComponent('🇭🇰 香港 SIP002')}`));

        const segments = splitMixedInput(raw);
        expect(segments.map(s => ({ kind: s.kind, startLine: s.startLine, endLine: s.endLine }))).toEqual([
            { kind: 'remote', startLine: 8, endLine: 8 },
            { kind: 'remote', startLine: 9, endLine: 9 },
            { kind: 'uri', startLine: 10, endLine: 10 },
            { kind: 'uri', startLine: 11, endLine: 11 }
        ]);
    });

    it('preserves // inside Base64 payloads and comment tokens inside quoted YAML/JSON strings', () => {
        const b64WithDoubleSlash = 'YWJj//ZGVmZ2hpamtsbW5vcHFyc3R1dnd4eXo=';
        const vmessWithDoubleSlash = u('vmess', `${b64WithDoubleSlash} // 洛杉矶 VMess`);
        expect(stripCommentsPreservingLines(b64WithDoubleSlash)).toBe(b64WithDoubleSlash);
        expect(stripCommentsPreservingLines(vmessWithDoubleSlash)).toBe(u('vmess', b64WithDoubleSlash));

        const yamlText = [
            'proxies:',
            '  /* 暂时下线香港 01',
            '  - name: 🇭🇰 香港 01',
            '    type: trojan',
            '    server: hk1.example.com',
            '    port: 443',
            '    password: old',
            '  */',
            '  - name: "🇯🇵 东京 #1 // 专线" // 备注说明',
            '    type: trojan',
            '    server: jp1.example.com # 东京入口',
            '    port: 443',
            '    password: "p/*not-comment*/#123//456"'
        ].join('\n');

        const parsedYaml = parseSubscriptionContent(yamlText);
        expect(parsedYaml.type).toBe('yamlConfig');
        expect(parsedYaml.proxies).toHaveLength(1);
        expect(parsedYaml.proxies[0].tag).toBe('🇯🇵 东京 #1 // 专线');
        expect(parsedYaml.proxies[0].password).toBe('p/*not-comment*/#123//456');

        const jsoncText = [
            '{',
            '  // Sing-Box JSONC 配置支持单行与多行注释及尾随逗号',
            '  "outbounds": [',
            '    /* { "type": "socks", "tag": "已停用", "server": "1.1.1.1", "server_port": 1080 }, */',
            '    {',
            '      "type": "socks",',
            '      "tag": "🇺🇸 住宅 SOCKS5", // 家宽出口',
            '      "server": "resi.example.com",',
            '      "server_port": 1080,',
            '    },',
            '  ]',
            '}'
        ].join('\n');

        const parsedSingbox = parseSubscriptionContent(jsoncText);
        expect(parsedSingbox.type).toBe('singboxConfig');
        expect(parsedSingbox.proxies).toHaveLength(1);
        expect(parsedSingbox.proxies[0].tag).toBe('🇺🇸 住宅 SOCKS5');
        expect(() => JSON.parse(stripJsoncComments(jsoncText))).not.toThrow();
    });

    it('detects unclosed /* block comments and handles exclude rules + Surge lines containing # in node names', () => {
        const unclosed = scanLinesWithComments('/* 未闭合注释\nvless' + sep + 'a@b:443#JP');
        expect(unclosed.hasComments).toBe(true);
        expect(unclosed.hasUnclosedBlock).toBe(true);

        const excludeRules = [
            '# 动态排除名单',
            '/* 暂时保留倍率节点',
            '倍率|高倍',
            '*/',
            'exact:🇭🇰 香港 #1 // 实测超时',
            '维护|测试 # 关键字过滤'
        ].join('\n');
        const matcher = compileNodeExcludeMatcher(excludeRules);
        expect(matcher('🇭🇰 香港 #1')).toBe(true);
        expect(matcher('🇭🇰 香港 #2')).toBe(false);
        expect(matcher('🇯🇵 东京 x2 倍率')).toBe(false);
        expect(matcher('🇺🇸 维护节点')).toBe(true);

        const surgeInput = [
            '; Surge 传统分号注释',
            '🇭🇰 香港 #1 = trojan, hk.example.com, 443, password=demo-pass, sni=hk.example.com # 专线备注'
        ].join('\n');
        const segments = splitMixedInput(surgeInput);
        expect(segments).toHaveLength(1);
        expect(segments[0].kind).toBe('surgeLine');
        expect(segments[0].raw).toContain('🇭🇰 香港 #1 = trojan');
        expect(segments[0].raw).not.toContain('专线备注');
    });

    it('aggregates across standard, inline, xray, preview, and ConfigStorageService with single & multi-line comments', async () => {
        const uuid = '11111111-1111-4111-8111-111111111111';
        const mixed = [
            '/*',
            u('hy2', 'dead-pass@dead.example.com:443#DeadCommentedNode'),
            '*/',
            '// 单行注释说明',
            `${u('vless', `${uuid}@jp.example.com:443?security=tls#${encodeURIComponent('🇯🇵 东京直连')}`)} // 活跃节点 1`,
            `${u('hy2', `live-pass@sg.example.com:8443?sni=sg.example.com#${encodeURIComponent('🇸🇬 新加坡 Hy2')}`)} /* 活跃节点 2 */`
        ].join('\n');

        const inlineRes = await buildClashProfile(mixed, 'inline');
        expect(inlineRes.nodeCount).toBe(2);
        expect(inlineRes.config.proxies.map(p => p.name)).toEqual(['🇯🇵 东京直连', '🇸🇬 新加坡 Hy2']);

        const stdBuilder = new ClashConfigBuilder(mixed, 'minimal', [], null, 'zh-CN', 'curl/7.74.0');
        await stdBuilder.build();
        expect(stdBuilder.config.proxies.map(p => p.name)).toEqual(['🇯🇵 东京直连', '🇸🇬 新加坡 Hy2']);

        const xrayRes = await buildMergedUriList(mixed, 'curl/7.74.0');
        expect(xrayRes.uris).toHaveLength(2);

        const previewStd = await buildNodePreview(mixed, { mode: 'standard' });
        expect(previewStd.nodeCount).toBe(2);
        expect(previewStd.nodes[0].startLine).toBe(5);
        expect(previewStd.nodes[1].startLine).toBe(6);

        const onlyComments = '/*\n' + u('hy2', 'pass@node.example.com:443#Node') + '\n*/\n# 全部已注释';
        const previewOnlyComments = await buildNodePreview(onlyComments, { mode: 'inline' });
        expect(previewOnlyComments.nodeCount).toBe(0);
        expect(previewOnlyComments.warnings[0]).toContain('仅包含注释');

        const storage = new ConfigStorageService(new MemoryKVAdapter());
        const sbId = await storage.saveConfig('singbox', '{\n // JSONC 注释\n "log": { "level": "info" /* 级别 */, }\n}');
        expect(await storage.getConfigById(sbId)).toEqual({ log: { level: 'info' } });
        const clashId = await storage.saveConfig('clash', '/* 多行注释 */\nmixed-port: 7890 // 端口\n');
        expect(await storage.getConfigById(clashId)).toEqual({ 'mixed-port': 7890 });
    });

    it('highlights single-line and multi-line comments and toggles line/block comments in formLogic', () => {
        const fakeWindow = { APP_TRANSLATIONS: {}, PREDEFINED_RULE_SETS: {}, location: { origin: u('https', 'example.com') } };
        const run = new Function('window', '(' + formLogicFn.toString() + ')(); return window.formData();');
        const data = run(fakeWindow);

        const sample = [
            '# 订阅清单',
            '/*',
            u('https', 'archived.example.com/sub'),
            '*/',
            `${u('vless', '11111111-1111-4111-8111-111111111111@jp.example.com:443#🇯🇵 东京')} // 晚高峰`
        ].join('\n');

        data.input = sample;
        const badges = data.getDetectedBadges();
        expect(badges).toEqual([{ label: 'VLESS', count: 1 }]);
        expect(data.getInputCommentStatus()).toEqual({
            hasComments: true,
            hasUnclosedBlock: false,
            onlyComments: false
        });

        const html = data.highlightInput(sample);
        expect(html).toContain('italic"># 订阅清单</span>');
        expect(html).toContain('italic">/*</span>');
        expect(html).toContain('italic">' + u('https', 'archived.example.com/sub') + '</span>');
        expect(html).toContain('text-emerald-600 dark:text-emerald-400 font-semibold">vless' + sep + '</span>');
        expect(html).toContain('text-amber-600 dark:text-amber-400">#🇯🇵 东京 </span>');
        expect(html).toContain('italic">// 晚高峰</span>');

        const excludeHtml = data.highlightExclude('/* 块注释 */\nexact:🇭🇰 香港 01 // 死节点\n倍率|测试');
        expect(excludeHtml).toContain('italic">/* 块注释 */</span>');
        expect(excludeHtml).toContain('text-rose-600 dark:text-rose-400 font-semibold">exact:</span>');
        expect(excludeHtml).toContain('italic">// 死节点</span>');

        const cfgHtml = data.highlightConfigEditor('{\n  // 端口配置\n  "mixed_port": 7890 /* 默认 */\n}', 'singbox');
        expect(cfgHtml).toContain('italic">// 端口配置</span>');
        expect(cfgHtml).toContain('italic">/* 默认 */</span>');
        expect(cfgHtml).toContain('text-violet-600 dark:text-violet-400">"mixed_port"</span>');

        const uriLine = u('hy2', 'pass@sg.example.com:443#SG');
        data.input = `# 顶部说明\n/*\n${uriLine}\n*/\n${uriLine}\n${uriLine}\n`;
        data.cleanAndDedupeInput();
        expect(data.input).toBe(`# 顶部说明\n/*\n${uriLine}\n*/\n${uriLine}`);

        data.input = `${uriLine}\n${u('trojan', 'p@hk.example.com:443#HK')}`;
        data.toggleLineComment('input', 'input');
        expect(data.input.split('\n').every(l => l.startsWith('# '))).toBe(true);
        data.toggleLineComment('input', 'input');
        expect(data.input.split('\n').every(l => !l.startsWith('#'))).toBe(true);

        data.toggleBlockComment('input', 'input');
        expect(data.input.startsWith('/*\n')).toBe(true);
        expect(data.input.endsWith('\n*/')).toBe(true);
        data.toggleBlockComment('input', 'input');
        expect(data.input.startsWith('/*')).toBe(false);
        expect(data.input.endsWith('*/')).toBe(false);
    });
});
