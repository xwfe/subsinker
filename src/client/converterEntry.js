import yaml from 'js-yaml';
import { splitMixedInput, parseLocalSegment } from '../parsers/mixedInputParser.js';
import { applyNodeNamingTransforms, applyPerSourceTransforms } from '../parsers/sourceDirectives.js';
import { proxyToUri } from '../parsers/proxyToUri.js';
import { deduplicateProxies, filterProxiesByOptions, isValidProxyNode } from '../builders/helpers/proxyHelpers.js';
import { ClashConfigBuilder } from '../builders/ClashConfigBuilder.js';
import { SingboxConfigBuilder } from '../builders/SingboxConfigBuilder.js';
import { SurgeConfigBuilder } from '../builders/SurgeConfigBuilder.js';
import { LoonConfigBuilder } from '../builders/LoonConfigBuilder.js';
import { QuantumultXConfigBuilder } from '../builders/QuantumultXConfigBuilder.js';
import { SurfboardConfigBuilder } from '../builders/SurfboardConfigBuilder.js';
import { PREDEFINED_RULE_SETS } from '../config/index.js';
import { encodeBase64 } from '../utils.js';
import { stripCommentsPreservingLines, compactMixedInput, compactExcludeRules } from '../utils/commentProcessor.js';
import { TARGET_FORMAT_SPECS, isProtocolSupportedByTarget } from '../utils/clientDetector.js';

function detectInputFormatLabel(rawText, segments = []) {
    const cleaned = stripCommentsPreservingLines(rawText || '').trim();
    if (!cleaned) return '等待输入';

    if (segments.length === 1 && segments[0].kind === 'configDoc' && segments[0].parsed) {
        const docType = segments[0].parsed.type;
        if (docType === 'singboxConfig') return 'Sing-Box JSON';
        if (docType === 'yamlConfig') return 'Clash YAML';
        if (docType === 'surgeConfig') {
            if (/\[server_local\]/i.test(cleaned)) return 'Quantumult X 配置';
            if (/\[Remote Rule\]/i.test(cleaned) || /=\s*(?:Shadowsocks|ShadowsocksR|Hysteria2)\s*,/.test(cleaned)) {
                return 'Loon 配置';
            }
            return 'Surge / Surfboard 配置';
        }
    }

    const kinds = new Set(segments.map(s => s.kind));
    if (kinds.size === 1) {
        if (kinds.has('uri')) return '代理分享链接 (URI)';
        if (kinds.has('yamlBlock')) return 'Clash YAML 节点段';
        if (kinds.has('inlineObject')) return 'JSON / YAML 节点对象';
        if (kinds.has('surgeLine')) {
            if (/^(?:shadowsocks|vmess|trojan|http|socks5)\s*=/im.test(cleaned)) {
                return 'Quantumult X 节点片段';
            }
            if (/=\s*(?:Shadowsocks|ShadowsocksR|Hysteria2)\s*,/.test(cleaned)) {
                return 'Loon 节点片段';
            }
            return 'Surge / Surfboard 节点片段';
        }
        if (kinds.has('raw')) return 'Base64 订阅文本';
        if (kinds.has('remote')) return '远程订阅链接 (需先体检导入)';
    }

    return '多格式混合输入';
}

function resolveSelectedRulesInput(selectedRules) {
    if (Array.isArray(selectedRules)) return selectedRules;
    if (typeof selectedRules === 'string' && PREDEFINED_RULE_SETS[selectedRules]) {
        return PREDEFINED_RULE_SETS[selectedRules];
    }
    return PREDEFINED_RULE_SETS.balanced;
}

function formatEmptyComment(targetFormat, message) {
    if (targetFormat === 'singbox') {
        return JSON.stringify({ _comment: message, outbounds: [] }, null, 2);
    }
    if (targetFormat === 'quanx') {
        return `; ${message}`;
    }
    return `# ${message}`;
}

/**
 * Pure-browser 100% offline bidirectional proxy format converter.
 * Performs zero network / Worker requests.
 */
export async function convertOffline(inputText, options = {}) {
    const targetFormat = TARGET_FORMAT_SPECS[options.targetFormat] ? options.targetFormat : 'clash-meta';
    const spec = TARGET_FORMAT_SPECS[targetFormat];
    const outputScope = options.outputScope === 'nodes' ? 'nodes' : 'full';
    const dedupe = options.dedupe !== false;
    const filterInfoNodes = Boolean(options.filterInfoNodes);
    const exclude = compactExcludeRules(typeof options.exclude === 'string' ? options.exclude : '');
    const replace = typeof options.replace === 'string' ? options.replace : '';
    const rename = typeof options.rename === 'string' ? options.rename.trim() : '';
    const groupByCountry = Boolean(options.groupByCountry);
    const includeAutoSelect = options.includeAutoSelect !== false;
    const rulesetMirror = options.rulesetMirror || 'gh-proxy';
    const lang = options.lang || 'zh-CN';
    const selectedRules = resolveSelectedRulesInput(options.selectedRules);

    const raw = compactMixedInput(typeof inputText === 'string' ? inputText : '');
    if (!raw) {
        return {
            ok: true,
            targetFormat,
            outputScope,
            detectedFormat: '等待输入',
            totalParsed: 0,
            exportedCount: 0,
            remoteUrlCount: 0,
            skippedNodes: [],
            spec,
            output: ''
        };
    }

    const segments = splitMixedInput(raw);
    const detectedFormat = detectInputFormatLabel(raw, segments);
    let remoteUrlCount = 0;
    const extracted = [];

    for (const seg of segments) {
        if (seg.kind === 'remote') {
            remoteUrlCount += 1;
            continue;
        }
        const localRes = await parseLocalSegment(seg, 'mihomo/1.19.3');
        if (Array.isArray(localRes.nestedRemoteUrls) && localRes.nestedRemoteUrls.length > 0) {
            remoteUrlCount += localRes.nestedRemoteUrls.length;
        }
        if (Array.isArray(localRes.proxies) && localRes.proxies.length > 0) {
            const { proxies: transformed } = applyPerSourceTransforms(localRes.proxies, seg.directives || null);
            extracted.push(...transformed);
        }
    }

    const validRaw = extracted.filter(item => item && item.tag && isValidProxyNode(item));
    const { proxies: filtered } = filterProxiesByOptions(validRaw, {
        dedupe,
        filterInfoNodes,
        exclude
    });
    let cleanedProxies = deduplicateProxies(filtered, { enabled: dedupe }).proxies;
    if (replace || rename) {
        cleanedProxies = applyNodeNamingTransforms(cleanedProxies, { replace, rename }).proxies;
    }
    const totalParsed = cleanedProxies.length;

    if (totalParsed === 0) {
        const hint = remoteUrlCount > 0
            ? `检测到 ${remoteUrlCount} 条远程订阅 URL；纯浏览器离线互转不发起网络请求，可先在「订阅聚合」运行节点体检后点击「从体检池导入」`
            : '未识别到有效的代理节点或配置内容，请检查输入格式';
        return {
            ok: false,
            targetFormat,
            outputScope,
            detectedFormat,
            totalParsed: 0,
            exportedCount: 0,
            remoteUrlCount,
            skippedNodes: [],
            spec,
            output: formatEmptyComment(targetFormat, hint)
        };
    }

    const skippedNodes = [];
    const compatibleProxies = [];

    for (const proxy of cleanedProxies) {
        const hasReality = Boolean(proxy.tls?.reality?.enabled);
        const transportType = proxy.transport?.type || '';
        const isXhttp = transportType === 'xhttp' || transportType === 'splithttp';
        const supported = isProtocolSupportedByTarget(proxy.type, targetFormat, hasReality, transportType);
        if (!supported) {
            const protoName = hasReality
                ? `${String(proxy.type).toUpperCase()}+Reality`
                : (isXhttp ? `${String(proxy.type).toUpperCase()}+XHTTP` : String(proxy.type).toUpperCase());
            skippedNodes.push({
                name: proxy.tag,
                protocol: protoName
            });
        } else {
            compatibleProxies.push(proxy);
        }
    }

    if (compatibleProxies.length === 0) {
        return {
            ok: false,
            targetFormat,
            outputScope,
            detectedFormat,
            totalParsed,
            exportedCount: 0,
            remoteUrlCount,
            skippedNodes,
            spec,
            output: formatEmptyComment(
                targetFormat,
                `共解析出 ${totalParsed} 个节点，但均不被 ${spec.label} 支持（已过滤 ${skippedNodes.length} 个不兼容协议节点）`
            )
        };
    }

    let output = '';
    let exportedCount = compatibleProxies.length;

    if (targetFormat === 'uri' || targetFormat === 'base64') {
        const uris = [];
        for (const p of compatibleProxies) {
            const uri = proxyToUri(p);
            if (uri) {
                uris.push(uri);
            } else {
                skippedNodes.push({ name: p.tag, protocol: String(p.type).toUpperCase() });
            }
        }
        exportedCount = uris.length;
        const plainText = uris.join('\n');
        output = targetFormat === 'base64' ? encodeBase64(plainText) : plainText;
    } else if (targetFormat === 'clash-meta' || targetFormat === 'clash-legacy') {
        const builder = new ClashConfigBuilder(
            '',
            selectedRules,
            [],
            undefined,
            lang,
            targetFormat === 'clash-legacy' ? 'Clash/v1.18.0' : 'mihomo/1.19.3',
            groupByCountry,
            false,
            undefined,
            undefined,
            includeAutoSelect,
            true
        );
        builder.setClashKernel(targetFormat === 'clash-legacy' ? 'legacy' : 'meta');
        builder.setFilterOptions({ dedupe, filterInfoNodes, exclude });
        builder.setRulesetMirror(rulesetMirror);
        builder.addCustomItems(cleanedProxies);
        exportedCount = builder.getProxies().length;

        if (outputScope === 'nodes') {
            const header = skippedNodes.length > 0
                ? `# Subsinker 内核兼容保护：${spec.label} 已自动跳过 ${skippedNodes.length} 个不兼容协议节点\n`
                : '';
            output = `${header}${yaml.dump({ proxies: builder.getProxies() }, { noRefs: true, lineWidth: -1 })}`;
        } else {
            builder.addSelectors();
            output = builder.formatConfig();
        }
    } else if (targetFormat === 'singbox') {
        const builder = new SingboxConfigBuilder(
            '',
            selectedRules,
            [],
            undefined,
            lang,
            'sing-box/1.12.0',
            groupByCountry,
            false,
            undefined,
            undefined,
            '1.12',
            includeAutoSelect
        );
        builder.setFilterOptions({ dedupe, filterInfoNodes, exclude });
        builder.setRulesetMirror(rulesetMirror);
        builder.addCustomItems(cleanedProxies);
        exportedCount = builder.getProxies().length;

        if (outputScope === 'nodes') {
            output = JSON.stringify(builder.getProxies(), null, 2);
        } else {
            builder.addSelectors();
            builder.formatConfig();
            exportedCount = builder.getProxies().length;
            output = JSON.stringify(builder.config, null, 2);
        }
    } else if (targetFormat === 'surge' || targetFormat === 'surfboard') {
        const BuilderCls = targetFormat === 'surfboard' ? SurfboardConfigBuilder : SurgeConfigBuilder;
        const builder = new BuilderCls(
            '',
            selectedRules,
            [],
            undefined,
            lang,
            targetFormat === 'surfboard' ? 'Surfboard/2.25.0' : 'Surge/3300',
            groupByCountry,
            includeAutoSelect
        );
        builder.setFilterOptions({ dedupe, filterInfoNodes, exclude });
        builder.setRulesetMirror(rulesetMirror);
        builder.addCustomItems(cleanedProxies);

        if (outputScope === 'nodes') {
            builder.pruneUnavailableChainedProxies();
            exportedCount = builder.getValidProxies().length;
            const lines = [];
            if (skippedNodes.length > 0) {
                lines.push(`# Subsinker 客户端兼容保护：${spec.label} 已自动跳过 ${skippedNodes.length} 个不支持的协议节点`);
            }
            lines.push(...builder.getValidProxies());
            output = lines.join('\n');
        } else {
            builder.addSelectors();
            exportedCount = builder.getValidProxies().length;
            output = builder.formatConfig();
        }
    } else if (targetFormat === 'loon') {
        const builder = new LoonConfigBuilder(
            '',
            selectedRules,
            [],
            undefined,
            lang,
            'Loon/810',
            groupByCountry,
            includeAutoSelect
        );
        builder.setFilterOptions({ dedupe, filterInfoNodes, exclude });
        builder.setRulesetMirror(rulesetMirror);
        builder.addCustomItems(cleanedProxies);
        exportedCount = builder.getValidProxies().length;

        if (outputScope === 'nodes') {
            const lines = [];
            if (skippedNodes.length > 0) {
                lines.push(`# Subsinker 客户端兼容保护：Loon 已自动跳过 ${skippedNodes.length} 个不支持的协议节点`);
            }
            lines.push(...builder.getValidProxies());
            output = lines.join('\n');
        } else {
            builder.addSelectors();
            output = builder.formatConfig();
        }
    } else if (targetFormat === 'quanx') {
        const builder = new QuantumultXConfigBuilder(
            '',
            selectedRules,
            [],
            undefined,
            lang,
            'Quantumult%20X/1.5.2',
            groupByCountry,
            includeAutoSelect
        );
        builder.setFilterOptions({ dedupe, filterInfoNodes, exclude });
        builder.setRulesetMirror(rulesetMirror);
        builder.addCustomItems(cleanedProxies);
        exportedCount = builder.getValidProxies().length;

        if (outputScope === 'nodes') {
            const lines = [];
            if (skippedNodes.length > 0) {
                lines.push(`; Subsinker 客户端兼容保护：Quantumult X 已自动跳过 ${skippedNodes.length} 个不支持的协议节点`);
            }
            lines.push(...builder.getValidProxies());
            output = lines.join('\n');
        } else {
            builder.addSelectors();
            output = builder.formatConfig();
        }
    }

    return {
        ok: exportedCount > 0,
        targetFormat,
        outputScope,
        detectedFormat,
        totalParsed,
        exportedCount,
        remoteUrlCount,
        skippedNodes,
        spec,
        output
    };
}

const SubsinkerConverter = {
    convert: convertOffline,
    TARGET_FORMAT_SPECS
};

export { TARGET_FORMAT_SPECS, SubsinkerConverter };

if (typeof window !== 'undefined') {
    window.SubsinkerConverter = SubsinkerConverter;
    window.dispatchEvent(new CustomEvent('subsinker:converter-ready'));
}
