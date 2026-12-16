import { splitMixedInput, parseLocalSegment } from '../parsers/mixedInputParser.js';
import { ProxyParser } from '../parsers/ProxyParser.js';
import { fetchSubscriptionWithFormat } from '../parsers/subscription/httpSubscriptionFetcher.js';
import { parseSubscriptionContent } from '../parsers/subscription/subscriptionContentParser.js';
import { proxyToUri } from '../parsers/proxyToUri.js';
import { decodeBase64, parseCountryFromNodeName } from '../utils.js';
import { inspectInlineSources } from '../profiles/inlineClash.js';
import { buildProxyFingerprint, deduplicateProxies, isValidProxyNode } from '../builders/helpers/proxyHelpers.js';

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

const INFO_HINT_RE = /套餐|剩余|到期|已用|重置|流量|官网|续费|地址|更新订阅|过期|有效|试用|公告|维护|客服|网址|禁止|订阅托管|激活订阅|超时请/;

function normalizeProtocolLabel(type) {
    const key = String(type || 'unknown').toLowerCase();
    return PROTOCOL_DISPLAY[key] || key.toUpperCase();
}

function summarizeNodeSafe(proxy, originMeta = null) {
    const name = String(proxy.tag || proxy.name || proxy.type || 'Unnamed').trim();
    const protocol = normalizeProtocolLabel(proxy.type);
    const country = parseCountryFromNodeName(name);
    const transport = proxy.transport?.type || proxy.network || (['hysteria2', 'hysteria', 'tuic', 'wireguard'].includes(proxy.type) ? 'udp' : 'tcp');
    const hasReality = Boolean(proxy.tls?.reality?.enabled || proxy['reality-opts']);
    const hasTls = hasReality || Boolean(proxy.tls?.enabled || proxy.tls === true || ['trojan', 'hysteria2', 'hysteria', 'tuic', 'anytls'].includes(proxy.type));
    const isInfoHint = INFO_HINT_RE.test(name);

    // Never expose server host/IP, port, passwords, UUIDs, or subscription tokens.
    const summary = {
        name,
        protocol,
        region: country ? `${country.emoji} ${country.code}` : '🌐 OTHER',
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

function finalizeSourceReport({ index, kind, startLine, endLine, status, reason, proxies }) {
    const validList = Array.isArray(proxies) ? proxies : [];
    const nodeCount = validList.length;
    const infoNodeCount = validList.filter(p => INFO_HINT_RE.test(String(p?.tag || p?.name || ''))).length;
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
        reason: finalReason,
        startLine,
        endLine
    };
}

/**
 * Collect all proxies from mixed heterogeneous inputs, skip invalid records,
 * deduplicate identical endpoints across formats, and convert them to shareable
 * URIs for Base64 subscription output (/xray).
 */
export async function buildMergedUriList(inputString, userAgent, logger) {
    const trimmed = (inputString || '').trim();
    if (!trimmed) return { uris: [], subscriptionUserinfo: undefined };

    const uris = [];
    const seenFingerprints = new Set();
    let subscriptionUserinfo;

    const recordProxy = (proxy, rawUri = null) => {
        if (!isValidProxyNode(proxy)) return;
        const fp = buildProxyFingerprint(proxy);
        if (fp) {
            if (seenFingerprints.has(fp)) return;
            seenFingerprints.add(fp);
        }
        const uri = rawUri || proxyToUri(proxy);
        if (uri) uris.push(uri);
    };

    const collectFromParsedProxies = (proxies) => {
        for (const p of proxies || []) {
            recordProxy(p);
        }
    };

    const recordRawUriSegment = async (rawLine) => {
        const parsed = await ProxyParser.parse(rawLine);
        if (parsed) {
            recordProxy(parsed, rawLine);
        }
    };

    // Fast path: single whole config document (YAML / Sing-Box JSON / Surge INI)
    const direct = parseSubscriptionContent(trimmed);
    if (direct && typeof direct === 'object' && direct.type) {
        collectFromParsedProxies(direct.proxies);
        return { uris, subscriptionUserinfo };
    }

    // Whole Base64 config document check
    const compact = trimmed.replace(/\s+/g, '');
    if (/^[A-Za-z0-9+/_-]+={0,2}$/.test(compact) && !trimmed.includes('://') && compact.length % 4 !== 1) {
        try {
            const normalized = compact.replace(/-/g, '+').replace(/_/g, '/');
            const decoded = decodeBase64(normalized + '='.repeat((4 - (normalized.length % 4)) % 4));
            const decodedDoc = parseSubscriptionContent(decoded);
            if (decodedDoc && typeof decodedDoc === 'object' && decodedDoc.type) {
                collectFromParsedProxies(decodedDoc.proxies);
                return { uris, subscriptionUserinfo };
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

    const segments = splitMixedInput(trimmed);
    for (const seg of segments) {
        if (seg.kind === 'remote') {
            try {
                const fetched = await fetchSubscriptionWithFormat(seg.raw, userAgent);
                if (!fetched) continue;
                if (fetched.subscriptionUserinfo && subscriptionUserinfo === undefined) {
                    subscriptionUserinfo = fetched.subscriptionUserinfo;
                }
                await processRemoteText(fetched.content);
            } catch (e) {
                logger?.warn?.('Failed to fetch remote subscription for /xray', e);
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
                } catch (e) {
                    logger?.warn?.('Failed to fetch nested remote subscription for /xray', e);
                }
            }
        }
    }

    return { uris, subscriptionUserinfo };
}

/**
 * Inspect and preview merged nodes across heterogeneous inputs without leaking secrets.
 */
export async function buildNodePreview(inputString, { mode = 'standard', userAgent } = {}) {
    const trimmed = (inputString || '').trim();
    if (!trimmed) {
        return {
            nodeCount: 0,
            dedupedCount: 0,
            protocolCounts: {},
            regionCounts: {},
            sources: [],
            nodes: [],
            warnings: ['输入内容为空'],
            mode
        };
    }

    if (mode === 'inline' || mode === 'smart') {
        const result = await inspectInlineSources(inputString);
        const rawProxies = result.proxies || [];
        const sources = (result.results || []).map(r => finalizeSourceReport({
            index: r.index,
            kind: r.kind,
            startLine: r.startLine,
            endLine: r.endLine,
            status: r.status,
            reason: r.reason,
            proxies: r.proxies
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
            protocolCounts,
            regionCounts,
            sources,
            nodes,
            warnings: result.warnings || [],
            mode: 'inline'
        };
    }

    // Standard multi-client mode preview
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
                    proxies: validSegProxies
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
                proxies: validLocalProxies
            }));
        }
    }

    if (skippedInvalidTotal > 0) {
        warnings.push(`已自动跳过 ${skippedInvalidTotal} 个字段缺失或端口无效的损坏节点。`);
    }

    const { proxies: allProxies, dedupedCount } = deduplicateProxies(rawCandidates);
    if (dedupedCount > 0) {
        warnings.push(`已自动合并去重 ${dedupedCount} 个跨源重复节点。`);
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
        protocolCounts,
        regionCounts,
        sources,
        nodes: allProxies.slice(0, 250).map(p => summarizeNodeSafe(p, originMap.get(p))),
        warnings,
        mode: 'standard'
    };
}
