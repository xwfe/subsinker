import { splitMixedInput, parseLocalSegment } from '../parsers/mixedInputParser.js';
import { ProxyParser } from '../parsers/ProxyParser.js';
import { fetchSubscriptionWithFormat } from '../parsers/subscription/httpSubscriptionFetcher.js';
import { parseSubscriptionContent } from '../parsers/subscription/subscriptionContentParser.js';
import { proxyToUri } from '../parsers/proxyToUri.js';
import { decodeBase64, parseCountryFromNodeName } from '../utils.js';
import { stripCommentsPreservingLines } from '../utils/commentProcessor.js';
import { inspectInlineSources } from '../profiles/inlineClash.js';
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

function finalizeSourceReport({ index, kind, startLine, endLine, status, reason, proxies, originMap }) {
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
        endLine
    };
}

/**
 * Collect all proxies from mixed heterogeneous inputs, skip invalid records,
 * apply dynamic info-node / exclude filters and lossless endpoint deduplication,
 * and convert them to shareable URIs for Base64 subscription output (/xray).
 */
export async function buildMergedUriList(inputString, userAgent, logger, filterOptions = {}) {
    const cleaned = stripCommentsPreservingLines(inputString || '');
    const trimmed = cleaned.trim();
    if (!trimmed) return { uris: [], subscriptionUserinfo: undefined };

    const rawRecords = [];
    let subscriptionUserinfo;

    const pushCandidate = (proxy, rawUri = null) => {
        if (!isValidProxyNode(proxy)) return;
        rawRecords.push({ proxy, rawUri });
    };

    const collectFromParsedProxies = (proxies) => {
        for (const p of proxies || []) {
            pushCandidate(p);
        }
    };

    const recordRawUriSegment = async (rawLine) => {
        const parsed = await ProxyParser.parse(rawLine);
        if (parsed) {
            pushCandidate(parsed, rawLine);
        }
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
        collectFromParsedProxies(direct.proxies);
        return finalizeUris();
    }

    const compact = trimmed.replace(/\s+/g, '');
    if (/^[A-Za-z0-9+/_-]+={0,2}$/.test(compact) && !trimmed.includes('://') && compact.length % 4 !== 1) {
        try {
            const normalized = compact.replace(/-/g, '+').replace(/_/g, '/');
            const decoded = decodeBase64(normalized + '='.repeat((4 - (normalized.length % 4)) % 4));
            const decodedDoc = parseSubscriptionContent(decoded);
            if (decodedDoc && typeof decodedDoc === 'object' && decodedDoc.type) {
                collectFromParsedProxies(decodedDoc.proxies);
                return finalizeUris();
            }
        } catch {
            // Fall through to segment processing.
        }
    }

    const processRemoteText = async (content) => {
        const doc = parseSubscriptionContent(content);
        if (doc && typeof doc === 'object' && doc.type) {
            collectFromParsedProxies(doc.proxies);
            return;
        }
        for (const rSeg of splitMixedInput(content)) {
            if (rSeg.kind === 'uri') {
                await recordRawUriSegment(rSeg.raw);
            } else if (rSeg.kind !== 'remote') {
                const { proxies } = await parseLocalSegment(rSeg, userAgent);
                collectFromParsedProxies(proxies);
            }
        }
    };

    const segments = splitMixedInput(cleaned);
    for (const seg of segments) {
        if (seg.kind === 'remote') {
            try {
                const fetched = await fetchSubscriptionWithFormat(seg.raw, userAgent);
                if (!fetched) continue;
                if (fetched.subscriptionUserinfo && subscriptionUserinfo === undefined) {
                    subscriptionUserinfo = fetched.subscriptionUserinfo;
                }
                await processRemoteText(fetched.content);
            } catch {
                logger?.warn?.('拉取远程订阅生成 /xray 失败');
            }
            continue;
        }

        if (seg.kind === 'uri') {
            await recordRawUriSegment(seg.raw);
            continue;
        }

        const { proxies, nestedRemoteUrls } = await parseLocalSegment(seg, userAgent);
        collectFromParsedProxies(proxies);

        if (Array.isArray(nestedRemoteUrls)) {
            for (const nestedUrl of nestedRemoteUrls) {
                try {
                    const fetched = await fetchSubscriptionWithFormat(nestedUrl, userAgent);
                    if (!fetched) continue;
                    if (fetched.subscriptionUserinfo && subscriptionUserinfo === undefined) {
                        subscriptionUserinfo = fetched.subscriptionUserinfo;
                    }
                    await processRemoteText(fetched.content);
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

    if (mode === 'inline' || mode === 'smart') {
        const result = await inspectInlineSources(inputString, {
            dedupe: dedupe !== false,
            filterInfoNodes: Boolean(filterInfoNodes),
            exclude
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
            originMap: result.originMap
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
        if (seg.kind === 'remote') {
            const fetched = await fetchSubscriptionWithFormat(seg.raw, userAgent);
            if (!fetched) {
                const reason = '拉取失败或响应超时';
                warnings.push(`来源 ${index}（远程订阅）：${reason}`);
                sources.push(finalizeSourceReport({
                    index,
                    kind: 'remote',
                    startLine: seg.startLine,
                    endLine: seg.endLine,
                    status: 'failed',
                    reason,
                    proxies: []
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
                    const localRes = await parseLocalSegment(rSeg, userAgent);
                    segCandidates.push(...localRes.proxies);
                }
            }
            const validSegProxies = segCandidates.filter(isValidProxyNode);
            skippedInvalidTotal += segCandidates.length - validSegProxies.length;
            if (validSegProxies.length === 0) {
                const reason = '未解析出有效节点';
                warnings.push(`来源 ${index}（远程订阅）：${reason}`);
                sources.push(finalizeSourceReport({
                    index,
                    kind: 'remote',
                    startLine: seg.startLine,
                    endLine: seg.endLine,
                    status: 'failed',
                    reason,
                    proxies: []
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
                    originMap
                }));
            }
            continue;
        }

        const { proxies } = await parseLocalSegment(seg, userAgent);
        const validLocalProxies = proxies.filter(isValidProxyNode);
        skippedInvalidTotal += proxies.length - validLocalProxies.length;
        if (validLocalProxies.length === 0) {
            const reason = proxies.length > 0 ? '节点字段缺失或端口无效' : '未能识别为支持的代理节点或订阅';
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
                proxies: []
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
                originMap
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
