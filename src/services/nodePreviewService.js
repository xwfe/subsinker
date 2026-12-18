import { splitMixedInput, parseLocalSegment } from '../parsers/mixedInputParser.js';
import { ProxyParser } from '../parsers/ProxyParser.js';
import { fetchSubscriptionWithFormat, isSafeRemoteSubscriptionUrl } from '../parsers/subscription/httpSubscriptionFetcher.js';
import { parseSubscriptionContent } from '../parsers/subscription/subscriptionContentParser.js';
import { proxyToUri } from '../parsers/proxyToUri.js';
import { decodeBase64, parseCountryFromNodeName } from '../utils.js';
import { stripCommentsPreservingLines } from '../utils/commentProcessor.js';
import { inspectInlineSources } from '../profiles/inlineClash.js';
import {
    DEFAULT_UPSTREAM_USER_AGENT,
    applyPerSourceTransforms,
    extractSourceDirectivesByLine,
    hasPerSourceTransformDirectives,
    resolveUpstreamUserAgent,
    summarizeDirectivesSafe
} from '../parsers/sourceDirectives.js';
import {
    deduplicateProxies,
    filterProxiesByOptions,
    isInfoHintNodeName,
    isValidProxyNode
} from '../builders/helpers/proxyHelpers.js';

const PROTOCOL_DISPLAY = {
    shadowsocks: 'SS',
    ss: 'SS',
    ssr: 'SSR',
    vmess: 'VMess',
    vless: 'VLESS',
    trojan: 'Trojan',
    hysteria2: 'Hysteria2',
    hysteria: 'Hysteria',
    tuic: 'TUIC',
    anytls: 'AnyTLS',
    socks: 'SOCKS5',
    socks5: 'SOCKS5',
    http: 'HTTP',
    wireguard: 'WireGuard',
    snell: 'Snell'
};

const SOURCE_KIND_LABELS = {
    remote: '远程订阅',
    uri: '手工节点',
    surgeLine: 'Surge 节点',
    inlineObject: '内联节点',
    yamlBlock: 'YAML 节点块',
    configDoc: '完整配置文档',
    raw: '订阅数据块'
};

function normalizeProtocolLabel(type) {
    const key = String(type || 'unknown').toLowerCase();
    return PROTOCOL_DISPLAY[key] || key.toUpperCase();
}

function summarizeNodeSafe(proxy, originMeta = null) {
    const name = String(proxy.tag || proxy.name || proxy.type || '未命名节点').trim();
    const protocol = normalizeProtocolLabel(proxy.type);
    const country = parseCountryFromNodeName(name);
    const transport = proxy.transport?.type || proxy.network || (['hysteria2', 'hysteria', 'tuic', 'wireguard'].includes(proxy.type) ? 'udp' : 'tcp');
    const hasReality = Boolean(proxy.tls?.reality?.enabled || proxy['reality-opts']);
    const hasTls = hasReality || Boolean(proxy.tls?.enabled || proxy.tls === true || ['trojan', 'hysteria2', 'hysteria', 'tuic', 'anytls'].includes(proxy.type));
    const isInfoHint = isInfoHintNodeName(name);

    // Never expose server host/IP, port, passwords, UUIDs, or subscription tokens.
    const summary = {
        name,
        protocol,
        region: country ? `${country.emoji} ${country.code}` : '🌐 其他',
        transport: String(transport).toUpperCase(),
        security: hasReality ? 'REALITY' : (hasTls ? 'TLS' : 'NONE'),
        isInfoHint
    };

    if (originMeta) {
        summary.sourceIndex = originMeta.sourceIndex;
        summary.sourceKind = originMeta.sourceKind;
        summary.startLine = originMeta.startLine;
        summary.endLine = originMeta.endLine;
        summary.removableSingle = Boolean(originMeta.singleNode);
    }
    return summary;
}

function finalizeSourceReport({
    index,
    kind,
    startLine,
    endLine,
    status,
    reason,
    proxies,
    originMap,
    directives = null,
    effectiveUa = ''
}) {
    const validList = Array.isArray(proxies) ? proxies : [];
    const nodeCount = validList.length;
    const singleNodeFallback = kind !== 'remote' && kind !== 'configDoc' && nodeCount === 1 && startLine === endLine;
    const protocolCounts = {};
    const regionCounts = {};
    let infoNodeCount = 0;

    const summarizedNodes = validList.map((p) => {
        const meta = (originMap && originMap.get(p)) || {
            sourceIndex: index,
            sourceKind: kind,
            startLine,
            endLine,
            singleNode: singleNodeFallback
        };
        const item = summarizeNodeSafe(p, meta);
        if (item.isInfoHint) infoNodeCount += 1;
        protocolCounts[item.protocol] = (protocolCounts[item.protocol] || 0) + 1;
        regionCounts[item.region] = (regionCounts[item.region] || 0) + 1;
        return item;
    });

    let finalStatus = status;
    let finalReason = reason || '';
    if (finalStatus === 'ok' && nodeCount === 0) {
        finalStatus = 'failed';
        finalReason = finalReason || '未解析出有效节点';
    } else if (finalStatus === 'ok' && nodeCount > 0 && infoNodeCount === nodeCount) {
        finalStatus = 'info_only';
        finalReason = '仅返回套餐到期/流量提示占位节点';
    }

    const safeDirectives = summarizeDirectivesSafe(directives);
    return {
        index,
        kind,
        kindLabel: SOURCE_KIND_LABELS[kind] || '输入源',
        status: finalStatus,
        nodeCount,
        infoNodeCount,
        protocolCounts,
        regionCounts,
        nodes: summarizedNodes.slice(0, 120),
        reason: finalReason,
        startLine,
        endLine,
        ...(safeDirectives ? { directives: safeDirectives } : {}),
        ...(effectiveUa ? { effectiveUa } : {})
    };
}

/**
 * Collect all proxies from mixed heterogeneous inputs, skip invalid records,
 * apply per-source directives, dynamic info-node / exclude filters, and lossless
 * endpoint deduplication, and convert them to shareable URIs for `/xray`.
 */
export async function buildMergedUriList(inputString, userAgent, logger, filterOptions = {}) {
    const rawText = inputString || '';
    const directiveIndex = extractSourceDirectivesByLine(rawText);
    const cleaned = stripCommentsPreservingLines(rawText);
    const trimmed = cleaned.trim();
    if (!trimmed) return { uris: [], subscriptionUserinfo: undefined };

    const rawLines = cleaned.split(/\r?\n/);
    let firstLine = 1;
    let lastLine = rawLines.length;
    while (firstLine <= lastLine && !rawLines[firstLine - 1]?.trim()) firstLine++;
    while (lastLine >= firstLine && !rawLines[lastLine - 1]?.trim()) lastLine--;
    const docDirectives = directiveIndex.getForRange(firstLine, lastLine);

    const rawRecords = [];
    let subscriptionUserinfo;

    const pushCandidatesWithDirectives = (candidates, directives = null) => {
        const valid = (candidates || []).filter(item => isValidProxyNode(item.proxy));
        if (!valid.length) return;
        if (!hasPerSourceTransformDirectives(directives)) {
            rawRecords.push(...valid);
            return;
        }
        const hasRename = Boolean(directives?.prefix || directives?.suffix);
        const rawUriByProxy = new WeakMap();
        const proxyList = valid.map((rec) => {
            if (rec.rawUri && !hasRename) {
                rawUriByProxy.set(rec.proxy, rec.rawUri);
            }
            return rec.proxy;
        });
        const { proxies: transformed } = applyPerSourceTransforms(proxyList, directives);
        for (const p of transformed) {
            rawRecords.push({ proxy: p, rawUri: rawUriByProxy.get(p) || null });
        }
    };

    const parseRawUriCandidate = async (rawLine, sourceUa) => {
        const parsed = await ProxyParser.parse(rawLine, sourceUa);
        if (parsed && isValidProxyNode(parsed)) {
            return { proxy: parsed, rawUri: rawLine };
        }
        return null;
    };

    const finalizeUris = () => {
        const rawMap = new WeakMap();
        const proxiesOnly = [];
        for (const rec of rawRecords) {
            if (rec.rawUri) rawMap.set(rec.proxy, rec.rawUri);
            proxiesOnly.push(rec.proxy);
        }
        const { proxies: filtered } = filterProxiesByOptions(proxiesOnly, filterOptions);
        const { proxies: deduped } = deduplicateProxies(filtered, { enabled: filterOptions.dedupe !== false });
        const uris = [];
        for (const p of deduped) {
            const uri = rawMap.get(p) || proxyToUri(p);
            if (uri) uris.push(uri);
        }
        return { uris, subscriptionUserinfo };
    };

    const direct = parseSubscriptionContent(cleaned);
    if (direct && typeof direct === 'object' && direct.type) {
        pushCandidatesWithDirectives(
            (direct.proxies || []).map(proxy => ({ proxy, rawUri: null })),
            docDirectives
        );
        return finalizeUris();
    }

    const compact = trimmed.replace(/\s+/g, '');
    if (/^[A-Za-z0-9+/_-]+={0,2}$/.test(compact) && !trimmed.includes('://') && compact.length % 4 !== 1) {
        try {
            const normalized = compact.replace(/-/g, '+').replace(/_/g, '/');
            const decoded = decodeBase64(normalized + '='.repeat((4 - (normalized.length % 4)) % 4));
            const decodedDoc = parseSubscriptionContent(decoded);
            if (decodedDoc && typeof decodedDoc === 'object' && decodedDoc.type) {
                pushCandidatesWithDirectives(
                    (decodedDoc.proxies || []).map(proxy => ({ proxy, rawUri: null })),
                    docDirectives
                );
                return finalizeUris();
            }
        } catch {
            // Fall through to segment processing.
        }
    }

    const collectRemoteRecords = async (content, sourceUa) => {
        const records = [];
        const doc = parseSubscriptionContent(content);
        if (doc && typeof doc === 'object' && doc.type) {
            for (const p of doc.proxies || []) {
                records.push({ proxy: p, rawUri: null });
            }
            return records;
        }
        for (const rSeg of splitMixedInput(content)) {
            if (rSeg.kind === 'uri') {
                const rec = await parseRawUriCandidate(rSeg.raw, sourceUa);
                if (rec) records.push(rec);
            } else if (rSeg.kind !== 'remote') {
                const { proxies } = await parseLocalSegment(rSeg, sourceUa);
                for (const p of proxies || []) {
                    records.push({ proxy: p, rawUri: null });
                }
            }
        }
        return records;
    };

    const buildFetchOpts = (directives) => {
        const opts = {};
        if (directives?.headers && Object.keys(directives.headers).length > 0) {
            opts.headers = directives.headers;
        }
        if (directives?.redirect === 'manual') {
            opts.redirect = 'manual';
        }
        return opts;
    };

    const segments = splitMixedInput(rawText);
    for (const seg of segments) {
        const segDirectives = seg.directives || null;
        const sourceUa = resolveUpstreamUserAgent({
            sourceDirectives: segDirectives,
            explicitUa: userAgent,
            fallbackUa: DEFAULT_UPSTREAM_USER_AGENT
        });

        if (seg.kind === 'remote') {
            try {
                const fetchOpts = buildFetchOpts(segDirectives);
                const fetched = Object.keys(fetchOpts).length > 0
                    ? await fetchSubscriptionWithFormat(seg.raw, sourceUa, fetchOpts)
                    : await fetchSubscriptionWithFormat(seg.raw, sourceUa);
                if (!fetched || fetched.errorReason) continue;
                if (fetched.subscriptionUserinfo && subscriptionUserinfo === undefined) {
                    subscriptionUserinfo = fetched.subscriptionUserinfo;
                }
                const remoteRecs = await collectRemoteRecords(fetched.content, sourceUa);
                pushCandidatesWithDirectives(remoteRecs, segDirectives);
            } catch {
                logger?.warn?.('拉取远程订阅生成 /xray 失败');
            }
            continue;
        }

        if (seg.kind === 'uri') {
            const rec = await parseRawUriCandidate(seg.raw, sourceUa);
            if (rec) pushCandidatesWithDirectives([rec], segDirectives);
            continue;
        }

        const { proxies, nestedRemoteUrls } = await parseLocalSegment(seg, sourceUa);
        pushCandidatesWithDirectives(
            (proxies || []).map(proxy => ({ proxy, rawUri: null })),
            segDirectives
        );

        if (Array.isArray(nestedRemoteUrls)) {
            for (const nestedUrl of nestedRemoteUrls) {
                try {
                    const fetchOpts = buildFetchOpts(segDirectives);
                    const fetched = Object.keys(fetchOpts).length > 0
                        ? await fetchSubscriptionWithFormat(nestedUrl, sourceUa, fetchOpts)
                        : await fetchSubscriptionWithFormat(nestedUrl, sourceUa);
                    if (!fetched || fetched.errorReason) continue;
                    if (fetched.subscriptionUserinfo && subscriptionUserinfo === undefined) {
                        subscriptionUserinfo = fetched.subscriptionUserinfo;
                    }
                    const remoteRecs = await collectRemoteRecords(fetched.content, sourceUa);
                    pushCandidatesWithDirectives(remoteRecs, segDirectives);
                } catch {
                    logger?.warn?.('拉取嵌套远程订阅生成 /xray 失败');
                }
            }
        }
    }

    return finalizeUris();
}

/**
 * Inspect and preview merged nodes across heterogeneous inputs without leaking secrets.
 * Upstream fetching uses the unified client UA policy (`clash.meta` default + per-source
 * `@ua` overrides), decoupled from browser User-Agent and output packaging mode.
 */
export async function buildNodePreview(inputString, {
    mode = 'custom',
    userAgent,
    dedupe = true,
    filterInfoNodes = false,
    exclude = ''
} = {}) {
    const trimmed = (inputString || '').trim();
    const activeTrimmed = stripCommentsPreservingLines(inputString || '').trim();
    if (!trimmed || !activeTrimmed) {
        return {
            nodeCount: 0,
            dedupedCount: 0,
            filteredInfoCount: 0,
            excludedCount: 0,
            protocolCounts: {},
            regionCounts: {},
            sources: [],
            nodes: [],
            warnings: [trimmed ? '当前输入仅包含注释内容，尚未启用有效订阅或节点。' : '输入内容为空'],
            mode
        };
    }

    const globalUpstreamUa = resolveUpstreamUserAgent({
        explicitUa: userAgent,
        fallbackUa: DEFAULT_UPSTREAM_USER_AGENT
    });

    if (mode === 'inline' || mode === 'smart') {
        const result = await inspectInlineSources(inputString, {
            dedupe: dedupe !== false,
            filterInfoNodes: Boolean(filterInfoNodes),
            exclude,
            userAgent: globalUpstreamUa
        });
        const rawProxies = result.proxies || [];
        const sources = (result.results || []).map(r => finalizeSourceReport({
            index: r.index,
            kind: r.kind,
            startLine: r.startLine,
            endLine: r.endLine,
            status: r.status,
            reason: r.reason,
            proxies: r.proxies,
            originMap: result.originMap,
            directives: r.directives,
            effectiveUa: r.effectiveUa
        }));
        const nodes = rawProxies.slice(0, 250).map(p => summarizeNodeSafe(p, result.originMap?.get(p)));
        const protocolCounts = {};
        const regionCounts = {};
        for (const p of rawProxies) {
            const summary = summarizeNodeSafe(p);
            protocolCounts[summary.protocol] = (protocolCounts[summary.protocol] || 0) + 1;
            regionCounts[summary.region] = (regionCounts[summary.region] || 0) + 1;
        }
        return {
            nodeCount: rawProxies.length,
            dedupedCount: result.dedupedCount || 0,
            filteredInfoCount: result.filteredInfoCount || 0,
            excludedCount: result.excludedCount || 0,
            protocolCounts,
            regionCounts,
            sources,
            nodes,
            warnings: result.warnings || [],
            mode: 'inline'
        };
    }

    // Custom (and legacy standard) multi-client mode preview
    const rawCandidates = [];
    const warnings = [];
    const sources = [];
    const originMap = new WeakMap();
    const segments = splitMixedInput(inputString);
    let skippedInvalidTotal = 0;

    for (let i = 0; i < segments.length; i++) {
        const seg = segments[i];
        const index = i + 1;
        const segDirectives = seg.directives || null;
        const sourceUa = resolveUpstreamUserAgent({
            sourceDirectives: segDirectives,
            explicitUa: globalUpstreamUa,
            fallbackUa: DEFAULT_UPSTREAM_USER_AGENT
        });

        if (seg.kind === 'remote') {
            const fetchOpts = { returnError: true };
            if (segDirectives?.headers && Object.keys(segDirectives.headers).length > 0) {
                fetchOpts.headers = segDirectives.headers;
            }
            if (segDirectives?.redirect === 'manual') {
                fetchOpts.redirect = 'manual';
            }

            const fetched = await fetchSubscriptionWithFormat(seg.raw, sourceUa, fetchOpts);
            if (!fetched || fetched.errorReason) {
                if (segDirectives?.passthrough === 'provider' && isSafeRemoteSubscriptionUrl(seg.raw)) {
                    const passthroughReason = '已启用 Clash 客户端直连 Provider（将由本机客户端直接拉取，服务端无需预展开）';
                    warnings.push(`来源 ${index}（远程订阅）：${passthroughReason}`);
                    sources.push(finalizeSourceReport({
                        index,
                        kind: 'remote',
                        startLine: seg.startLine,
                        endLine: seg.endLine,
                        status: 'passthrough',
                        reason: passthroughReason,
                        proxies: [],
                        directives: segDirectives,
                        effectiveUa: sourceUa
                    }));
                    continue;
                }

                const reason = fetched?.errorReason || '拉取失败或响应超时';
                warnings.push(`来源 ${index}（远程订阅）：${reason}`);
                sources.push(finalizeSourceReport({
                    index,
                    kind: 'remote',
                    startLine: seg.startLine,
                    endLine: seg.endLine,
                    status: 'failed',
                    reason,
                    proxies: [],
                    directives: segDirectives,
                    effectiveUa: sourceUa
                }));
                continue;
            }

            const segCandidates = [];
            const parsed = parseSubscriptionContent(fetched.content);
            if (parsed && typeof parsed === 'object' && Array.isArray(parsed.proxies)) {
                segCandidates.push(...parsed.proxies);
            } else {
                for (const rSeg of splitMixedInput(fetched.content)) {
                    if (rSeg.kind === 'remote') continue;
                    const localRes = await parseLocalSegment(rSeg, sourceUa);
                    segCandidates.push(...localRes.proxies);
                }
            }
            const validRawProxies = segCandidates.filter(isValidProxyNode);
            skippedInvalidTotal += segCandidates.length - validRawProxies.length;
            const { proxies: validSegProxies } = applyPerSourceTransforms(validRawProxies, segDirectives);

            if (validSegProxies.length === 0) {
                const reason = validRawProxies.length > 0 ? '单源过滤后无剩余节点' : '未解析出有效节点';
                warnings.push(`来源 ${index}（远程订阅）：${reason}`);
                sources.push(finalizeSourceReport({
                    index,
                    kind: 'remote',
                    startLine: seg.startLine,
                    endLine: seg.endLine,
                    status: 'failed',
                    reason,
                    proxies: [],
                    directives: segDirectives,
                    effectiveUa: fetched.effectiveUa || sourceUa
                }));
            } else {
                for (const p of validSegProxies) {
                    originMap.set(p, {
                        sourceIndex: index,
                        sourceKind: 'remote',
                        startLine: seg.startLine,
                        endLine: seg.endLine,
                        singleNode: false
                    });
                }
                rawCandidates.push(...validSegProxies);
                sources.push(finalizeSourceReport({
                    index,
                    kind: 'remote',
                    startLine: seg.startLine,
                    endLine: seg.endLine,
                    status: 'ok',
                    proxies: validSegProxies,
                    originMap,
                    directives: segDirectives,
                    effectiveUa: fetched.effectiveUa || sourceUa
                }));
            }
            continue;
        }

        const { proxies } = await parseLocalSegment(seg, sourceUa);
        const validRawLocal = proxies.filter(isValidProxyNode);
        skippedInvalidTotal += proxies.length - validRawLocal.length;
        const { proxies: validLocalProxies } = applyPerSourceTransforms(validRawLocal, segDirectives);

        if (validLocalProxies.length === 0) {
            const reason = validRawLocal.length > 0
                ? '单源过滤后无剩余节点'
                : (proxies.length > 0 ? '节点字段缺失或端口无效' : '未能识别为支持的代理节点或订阅');
            if (proxies.length === 0) {
                warnings.push(`第 ${index} 项输入${reason}`);
            }
            sources.push(finalizeSourceReport({
                index,
                kind: seg.kind,
                startLine: seg.startLine,
                endLine: seg.endLine,
                status: 'failed',
                reason,
                proxies: [],
                directives: segDirectives
            }));
        } else {
            const singleNode = validLocalProxies.length === 1 && seg.startLine === seg.endLine && seg.kind !== 'configDoc';
            for (const p of validLocalProxies) {
                originMap.set(p, {
                    sourceIndex: index,
                    sourceKind: seg.kind,
                    startLine: seg.startLine,
                    endLine: seg.endLine,
                    singleNode
                });
            }
            rawCandidates.push(...validLocalProxies);
            sources.push(finalizeSourceReport({
                index,
                kind: seg.kind,
                startLine: seg.startLine,
                endLine: seg.endLine,
                status: 'ok',
                proxies: validLocalProxies,
                originMap,
                directives: segDirectives
            }));
        }
    }

    if (skippedInvalidTotal > 0) {
        warnings.push(`已自动跳过 ${skippedInvalidTotal} 个字段缺失或端口无效的损坏节点。`);
    }

    const { proxies: filteredCandidates, filteredInfoCount, excludedCount } = filterProxiesByOptions(rawCandidates, {
        filterInfoNodes: Boolean(filterInfoNodes),
        exclude
    });
    if (filteredInfoCount > 0) {
        warnings.push(`已动态过滤 ${filteredInfoCount} 个套餐到期/流量提示占位节点。`);
    }
    if (excludedCount > 0) {
        warnings.push(`已按排除规则屏蔽 ${excludedCount} 个指定节点。`);
    }

    const { proxies: allProxies, dedupedCount } = deduplicateProxies(filteredCandidates, {
        enabled: dedupe !== false
    });
    if (dedupedCount > 0) {
        warnings.push(`已自动合并去重 ${dedupedCount} 个连接参数完全相同的重复节点。`);
    }

    const protocolCounts = {};
    const regionCounts = {};
    let ssrOrSnellCount = 0;
    let vlessOrAnytlsCount = 0;

    for (const p of allProxies) {
        const summary = summarizeNodeSafe(p);
        protocolCounts[summary.protocol] = (protocolCounts[summary.protocol] || 0) + 1;
        regionCounts[summary.region] = (regionCounts[summary.region] || 0) + 1;
        if (p.type === 'ssr' || p.type === 'snell') ssrOrSnellCount++;
        if (p.type === 'vless' || p.type === 'anytls' || p.type === 'ssr' || p.type === 'wireguard') vlessOrAnytlsCount++;
    }

    if (ssrOrSnellCount > 0) {
        warnings.push(`含 ${ssrOrSnellCount} 个 SSR/Snell 节点：Clash 可正常使用，Sing-Box 输出会自动跳过不兼容协议。`);
    }
    if (vlessOrAnytlsCount > 0) {
        warnings.push(`含 ${vlessOrAnytlsCount} 个 VLESS/AnyTLS/SSR/WireGuard 节点：Surge 输出会将其标记为注释并从策略组排除。`);
    }

    return {
        nodeCount: allProxies.length,
        dedupedCount,
        filteredInfoCount,
        excludedCount,
        protocolCounts,
        regionCounts,
        sources,
        nodes: allProxies.slice(0, 250).map(p => summarizeNodeSafe(p, originMap.get(p))),
        warnings,
        mode: mode === 'standard' ? 'standard' : 'custom'
    };
}
