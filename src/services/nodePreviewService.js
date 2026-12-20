import yaml from 'js-yaml';
import { splitMixedInput, parseLocalSegment } from '../parsers/mixedInputParser.js';
import { ProxyParser } from '../parsers/ProxyParser.js';
import { convertYamlProxyToObject } from '../parsers/convertYamlProxyToObject.js';
import { fetchSubscriptionWithFormat, isSafeRemoteSubscriptionUrl } from '../parsers/subscription/httpSubscriptionFetcher.js';
import {
    parseSubscriptionContent,
    sliceClashYamlSections,
    stripNonStandardYamlCommentsFast
} from '../parsers/subscription/subscriptionContentParser.js';
import {
    expandNestedClashProviders,
    tryLoadClashYamlWithProviders
} from '../parsers/subscription/nestedProviderExpander.js';
import { proxyToUri } from '../parsers/proxyToUri.js';
import { decodeBase64, parseCountryFromNodeName } from '../utils.js';
import { stripCommentsPreservingLines } from '../utils/commentProcessor.js';
import { inspectInlineSources } from '../profiles/inlineClash.js';
import { ClashConfigBuilder } from '../builders/ClashConfigBuilder.js';
import { SingboxConfigBuilder } from '../builders/SingboxConfigBuilder.js';
import { SurgeConfigBuilder } from '../builders/SurgeConfigBuilder.js';
import { ServiceError } from './errors.js';
import {
    DEFAULT_UPSTREAM_USER_AGENT,
    applyNodeNamingTransforms,
    applyPerSourceTransforms,
    extractSourceDirectivesByLine,
    hasPerSourceTransformDirectives,
    resolveUpstreamUserAgent,
    summarizeDirectivesSafe
} from '../parsers/sourceDirectives.js';
import {
    buildProxyFingerprint,
    deduplicateProxies,
    filterProxiesByOptions,
    isInfoHintNodeName,
    isValidProxyNode
} from '../builders/helpers/proxyHelpers.js';
import {
    aggregateSubscriptionUserinfos,
    parseSubscriptionUserinfoHeader
} from '../utils/subscriptionUserinfo.js';
import { getProtocolClientCompatibility } from '../utils/clientDetector.js';

const SHARED_CLASH_CONVERTER = new ClashConfigBuilder('', [], [], {}, 'zh-CN');
const SHARED_SINGBOX_CONVERTER = new SingboxConfigBuilder('', [], [], {}, 'zh-CN');
const SHARED_SURGE_CONVERTER = new SurgeConfigBuilder('', [], [], {}, 'zh-CN');
const RAW_PROXY_META_SYM = Symbol('rawProxyMeta');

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
    snell: 'Snell',
    mieru: 'Mieru',
    sudoku: 'Sudoku',
    masque: 'Masque',
    ssh: 'SSH'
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

function buildLightweightNodePayload(proxy, finalName) {
    const rawMeta = proxy?.[RAW_PROXY_META_SYM] || null;
    const isNativeClash = !proxy?.tag && Boolean(proxy?.name && proxy?.type);
    const sbBase = proxy?.tag ? proxy : (isNativeClash ? convertYamlProxyToObject(proxy) : null);
    const sbNamed = sbBase ? { ...sbBase, tag: finalName } : null;
    if (sbNamed && sbNamed[RAW_PROXY_META_SYM]) {
        delete sbNamed[RAW_PROXY_META_SYM];
    }

    let clashObj = null;
    try {
        if (rawMeta?.rawClash && typeof rawMeta.rawClash === 'object') {
            clashObj = pruneUndefinedDeep({ ...rawMeta.rawClash, name: finalName });
        } else if (isNativeClash) {
            const copy = { ...proxy, name: finalName };
            delete copy[RAW_PROXY_META_SYM];
            clashObj = pruneUndefinedDeep(copy);
        } else if (sbNamed) {
            const converted = SHARED_CLASH_CONVERTER.convertProxy(sbNamed);
            if (converted) clashObj = pruneUndefinedDeep(converted);
        }
    } catch {
        clashObj = null;
    }

    let singboxObj = null;
    try {
        if (sbNamed) {
            const convertedSb = SHARED_SINGBOX_CONVERTER.convertProxy(sbNamed);
            if (convertedSb) singboxObj = pruneUndefinedDeep(convertedSb);
        }
    } catch {
        singboxObj = null;
    }

    let shareUri = '';
    try {
        if (sbNamed) {
            shareUri = proxyToUri(sbNamed) || '';
        }
    } catch {
        shareUri = '';
    }

    let surgeLine = '';
    try {
        if (sbNamed) {
            const rawSurge = SHARED_SURGE_CONVERTER.convertProxy(sbNamed);
            if (typeof rawSurge === 'string' && rawSurge.trim() && !rawSurge.trim().startsWith('#')) {
                surgeLine = rawSurge.trim();
            }
        }
    } catch {
        surgeLine = '';
    }

    let fingerprint = '';
    try {
        fingerprint = buildProxyFingerprint(isNativeClash ? proxy : (sbNamed || proxy)) || '';
    } catch {
        fingerprint = '';
    }

    return {
        origName: rawMeta?.origName || finalName,
        rawClash: rawMeta?.rawClash ? pruneUndefinedDeep(rawMeta.rawClash) : (isNativeClash ? clashObj : null),
        rawLine: rawMeta?.rawLine || '',
        rawLabel: rawMeta?.rawLabel || '',
        clashObj,
        singboxObj,
        shareUri,
        surgeLine,
        fingerprint,
        dialerProxy: String(proxy?.['dialer-proxy'] || proxy?.detour || '')
    };
}

function summarizeNodeSafe(proxy, originMeta = null, includeNodePayloads = false) {
    const name = String(proxy.tag || proxy.name || proxy.type || '未命名节点').trim();
    const protocol = normalizeProtocolLabel(proxy.type);
    const country = parseCountryFromNodeName(name);
    const transport = proxy.transport?.type || proxy.network || (['hysteria2', 'hysteria', 'tuic', 'wireguard'].includes(proxy.type) ? 'udp' : 'tcp');
    const hasReality = Boolean(proxy.tls?.reality?.enabled || proxy['reality-opts']);
    const hasTls = hasReality || Boolean(proxy.tls?.enabled || proxy.tls === true || ['trojan', 'hysteria2', 'hysteria', 'tuic', 'anytls'].includes(proxy.type));
    const isInfoHint = isInfoHintNodeName(name);
    const dialerProxy = String(proxy?.['dialer-proxy'] || proxy?.detour || '').trim();
    const compat = getProtocolClientCompatibility(protocol);
    const isXhttp = ['xhttp', 'splithttp'].includes(String(transport).toLowerCase());
    const unsupportedClients = isXhttp
        ? [...new Set([...compat.unsupportedClients, 'Sing-Box', 'Surge'])]
        : compat.unsupportedClients;

    // Default `/api/preview` never exposes server host/IP, port, passwords, UUIDs, or tokens.
    // Only when `includeNodePayloads` is requested by the authenticated workbench UI do we
    // attach lightweight structured node payloads so all post-check actions (viewing source,
    // generating single-node QR codes, filtering, excluding, prefixing) run 100% locally in
    // browser RAM with ZERO extra Cloudflare Worker requests.
    const summary = {
        name,
        protocol,
        region: country ? `${country.emoji} ${country.code}` : '🌐 其他',
        transport: String(transport).toUpperCase(),
        security: hasReality ? 'REALITY' : (hasTls ? 'TLS' : 'NONE'),
        isInfoHint,
        ...(dialerProxy ? { dialerProxy } : {}),
        ...(unsupportedClients.length > 0 ? { unsupportedClients } : {})
    };

    if (originMeta) {
        summary.sourceIndex = originMeta.sourceIndex;
        summary.sourceKind = originMeta.sourceKind;
        summary.startLine = originMeta.startLine;
        summary.endLine = originMeta.endLine;
        summary.removableSingle = Boolean(originMeta.singleNode);
        if (typeof originMeta.sourceNodeIndex === 'number') {
            summary.sourceNodeIndex = originMeta.sourceNodeIndex;
        }
    }

    if (includeNodePayloads) {
        summary.nodePayload = buildLightweightNodePayload(proxy, name);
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
    effectiveUa = '',
    subscriptionUserinfo = '',
    isRedirect3xx = false,
    redirectUrl = '',
    includeNodePayloads = false
}) {
    const validList = Array.isArray(proxies) ? proxies : [];
    const nodeCount = validList.length;
    const singleNodeFallback = kind !== 'remote' && kind !== 'configDoc' && nodeCount === 1 && startLine === endLine;
    const protocolCounts = {};
    const regionCounts = {};
    let infoNodeCount = 0;

    const summarizedNodes = validList.map((p, idxInSource) => {
        const existingMeta = originMap && originMap.get(p);
        if (existingMeta && existingMeta.sourceNodeIndex === undefined) {
            existingMeta.sourceNodeIndex = idxInSource;
        }
        const meta = existingMeta || {
            sourceIndex: index,
            sourceKind: kind,
            startLine,
            endLine,
            singleNode: singleNodeFallback,
            sourceNodeIndex: idxInSource
        };
        const item = summarizeNodeSafe(p, meta, includeNodePayloads);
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
    const parsedUserinfo = subscriptionUserinfo ? parseSubscriptionUserinfoHeader(subscriptionUserinfo) : null;
    let redirectHostHint = '';
    if (redirectUrl) {
        try {
            const u = new URL(redirectUrl);
            const shortPath = u.pathname.length > 24 ? `${u.pathname.slice(0, 24)}…` : u.pathname;
            redirectHostHint = `${u.hostname}${shortPath}`;
        } catch {
            redirectHostHint = '';
        }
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
        nodes: includeNodePayloads ? summarizedNodes.slice(0, 400) : summarizedNodes.slice(0, 120),
        reason: finalReason,
        startLine,
        endLine,
        ...(safeDirectives ? { directives: safeDirectives } : {}),
        ...(effectiveUa ? { effectiveUa } : {}),
        ...(parsedUserinfo ? { userinfo: parsedUserinfo } : {}),
        ...(isRedirect3xx ? { isRedirect3xx: true } : {}),
        ...(redirectHostHint ? { redirectHostHint } : {}),
        ...(includeNodePayloads && redirectUrl ? { redirectUrl } : {})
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
    const collectedUserinfos = [];

    const pushCandidatesWithDirectives = (candidates, directives = null) => {
        const valid = (candidates || []).filter(item => isValidProxyNode(item.proxy));
        if (!valid.length) return;
        if (!hasPerSourceTransformDirectives(directives)) {
            rawRecords.push(...valid);
            return;
        }
        const hasRename = Boolean(directives?.prefix || directives?.suffix || directives?.replace || directives?.rename);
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

    const XRAY_ENDPOINT_SKIPPED_TYPES = new Set(['snell', 'mieru', 'sudoku', 'masque', 'ssh']);

    const finalizeUris = () => {
        const hasGlobalNaming = Boolean(filterOptions.replace || filterOptions.rename);
        const rawMap = new WeakMap();
        const proxiesOnly = [];
        for (const rec of rawRecords) {
            if (rec.rawUri && !hasGlobalNaming) rawMap.set(rec.proxy, rec.rawUri);
            proxiesOnly.push(rec.proxy);
        }
        const { proxies: filtered } = filterProxiesByOptions(proxiesOnly, filterOptions);
        let { proxies: deduped } = deduplicateProxies(filtered, { enabled: filterOptions.dedupe !== false });
        if (hasGlobalNaming) {
            deduped = applyNodeNamingTransforms(deduped, {
                replace: filterOptions.replace,
                rename: filterOptions.rename
            }).proxies;
        }
        const uris = [];
        for (const p of deduped) {
            if (XRAY_ENDPOINT_SKIPPED_TYPES.has(String(p?.type || '').toLowerCase())) {
                continue;
            }
            const uri = rawMap.get(p) || proxyToUri(p);
            if (uri) uris.push(uri);
        }
        const aggregatedUserinfo = collectedUserinfos.length > 0
            ? (aggregateSubscriptionUserinfos(collectedUserinfos)?.header || collectedUserinfos[0])
            : undefined;
        return { uris, subscriptionUserinfo: aggregatedUserinfo };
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

    const collectRemoteRecords = async (content, sourceUa, parentUrl = '', segDirectives = null) => {
        const records = [];
        const doc = parseSubscriptionContent(content);
        const providerDoc = content.includes('proxy-providers') ? tryLoadClashYamlWithProviders(content) : null;
        if (doc && typeof doc === 'object' && doc.type) {
            for (const p of doc.proxies || []) {
                records.push({ proxy: p, rawUri: null });
            }
        }
        if (providerDoc) {
            const nestedRes = await expandNestedClashProviders(providerDoc, {
                parentUrl,
                userAgent: sourceUa,
                directives: segDirectives,
                allowCrossOrigin: Boolean(segDirectives?.expandProviders)
            });
            for (const ui of nestedRes.userinfos || []) {
                collectedUserinfos.push(ui);
            }
            for (const p of nestedRes.proxies || []) {
                records.push({ proxy: p, rawUri: null });
            }
            return records;
        }
        if (doc && typeof doc === 'object' && doc.type) {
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
                if (fetched.subscriptionUserinfo) {
                    collectedUserinfos.push(fetched.subscriptionUserinfo);
                }
                const remoteRecs = await collectRemoteRecords(fetched.content, fetched.effectiveUa || sourceUa, fetched.url || seg.raw, segDirectives);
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
                    if (fetched.subscriptionUserinfo) {
                        collectedUserinfos.push(fetched.subscriptionUserinfo);
                    }
                    const remoteRecs = await collectRemoteRecords(fetched.content, fetched.effectiveUa || sourceUa, fetched.url || nestedUrl, segDirectives);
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
    exclude = '',
    replace = '',
    rename = '',
    includeNodePayloads = false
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

    const withPayloads = Boolean(includeNodePayloads);
    const globalUpstreamUa = resolveUpstreamUserAgent({
        explicitUa: userAgent,
        fallbackUa: DEFAULT_UPSTREAM_USER_AGENT
    });

    if (mode === 'inline' || mode === 'smart') {
        const result = await inspectInlineSources(inputString, {
            dedupe: dedupe !== false,
            filterInfoNodes: Boolean(filterInfoNodes),
            exclude,
            replace,
            rename,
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
            effectiveUa: r.effectiveUa,
            subscriptionUserinfo: r.subscriptionUserinfo || '',
            isRedirect3xx: Boolean(r.isRedirect3xx),
            redirectUrl: r.redirectUrl || '',
            includeNodePayloads: withPayloads
        }));
        const trafficSummary = aggregateSubscriptionUserinfos(
            sources.map(s => s.userinfo).filter(Boolean)
        )?.summary || null;
        const nodeCap = withPayloads ? 400 : 250;
        const nodes = rawProxies.slice(0, nodeCap).map(p => summarizeNodeSafe(p, result.originMap?.get(p), withPayloads));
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
            ...(trafficSummary ? { trafficSummary } : {}),
            mode: 'inline'
        };
    }

    // Custom (and legacy standard) multi-client mode preview
    const rawCandidates = [];
    const warnings = [];
    const sources = [];
    const originMap = new WeakMap();
    const segments = splitMixedInput(inputString);
    const rawInputLines = withPayloads ? String(inputString).split(/\r?\n/) : [];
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
                    effectiveUa: sourceUa,
                    isRedirect3xx: Boolean(fetched?.isRedirect3xx),
                    redirectUrl: fetched?.redirectUrl || '',
                    includeNodePayloads: withPayloads
                }));
                continue;
            }

            const segCandidates = [];
            let blockedCrossOriginProviders = 0;
            let unsafeNestedProviders = 0;
            const providerDoc = fetched.content.includes('proxy-providers')
                ? tryLoadClashYamlWithProviders(fetched.content)
                : null;
            const parsed = parseSubscriptionContent(fetched.content, {
                proxiesOnly: true,
                includeRawProxies: withPayloads
            });
            if (parsed && typeof parsed === 'object' && Array.isArray(parsed.proxies)) {
                const rawList = Array.isArray(parsed.rawProxies) ? parsed.rawProxies : [];
                const rawLabel = parsed.type === 'yamlConfig'
                    ? '上游原始 YAML'
                    : (parsed.type === 'singboxConfig' ? '上游原始 JSON' : '上游原始节点');
                for (let pIdx = 0; pIdx < parsed.proxies.length; pIdx++) {
                    const p = parsed.proxies[pIdx];
                    if (withPayloads && p && typeof p === 'object') {
                        p[RAW_PROXY_META_SYM] = {
                            origName: String(p.tag || p.name || '').trim(),
                            rawClash: parsed.type === 'yamlConfig' ? (rawList[pIdx] || null) : null,
                            rawLine: '',
                            rawLabel
                        };
                    }
                    segCandidates.push(p);
                }
            } else if (!providerDoc) {
                for (const rSeg of splitMixedInput(fetched.content)) {
                    if (rSeg.kind === 'remote') continue;
                    const localRes = await parseLocalSegment(rSeg, sourceUa);
                    for (const p of localRes.proxies) {
                        if (withPayloads && p && typeof p === 'object') {
                            p[RAW_PROXY_META_SYM] = {
                                origName: String(p.tag || p.name || '').trim(),
                                rawClash: null,
                                rawLine: localRes.proxies.length === 1 ? String(rSeg.raw || '').trim() : '',
                                rawLabel: '上游原始节点'
                            };
                        }
                        segCandidates.push(p);
                    }
                }
            }
            if (providerDoc) {
                const nestedRes = await expandNestedClashProviders(providerDoc, {
                    parentUrl: fetched.url || seg.raw,
                    userAgent: fetched.effectiveUa || sourceUa,
                    directives: segDirectives,
                    allowCrossOrigin: Boolean(segDirectives?.expandProviders),
                    includeRawProxies: withPayloads
                });
                blockedCrossOriginProviders = nestedRes.blockedCrossOriginCount || 0;
                unsafeNestedProviders = nestedRes.unsafeUrlCount || 0;
                if (!fetched.subscriptionUserinfo && nestedRes.userinfos?.length > 0) {
                    fetched.subscriptionUserinfo = aggregateSubscriptionUserinfos(nestedRes.userinfos)?.header || nestedRes.userinfos[0];
                }
                for (let npIdx = 0; npIdx < nestedRes.proxies.length; npIdx++) {
                    const np = nestedRes.proxies[npIdx];
                    if (withPayloads && np && typeof np === 'object') {
                        np[RAW_PROXY_META_SYM] = {
                            origName: String(np.tag || np.name || '').trim(),
                            rawClash: nestedRes.rawProxies?.[npIdx] || null,
                            rawLine: '',
                            rawLabel: '嵌套 Provider 节点'
                        };
                    }
                    segCandidates.push(np);
                }
            }
            if (segCandidates.length > 4000) {
                const reason = `来源单源节点数量超限（共 ${segCandidates.length} 个，上限 4000 个）。`;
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
                    effectiveUa: fetched.effectiveUa || sourceUa,
                    subscriptionUserinfo: fetched.subscriptionUserinfo || '',
                    includeNodePayloads: withPayloads
                }));
                continue;
            }

            const validRawProxies = segCandidates.filter(isValidProxyNode);
            skippedInvalidTotal += segCandidates.length - validRawProxies.length;
            const { proxies: validSegProxies } = applyPerSourceTransforms(validRawProxies, segDirectives);

            if (validSegProxies.length === 0) {
                const reason = validRawProxies.length > 0
                    ? '单源过滤后无剩余节点'
                    : (segCandidates.length > 0
                        ? '来源返回的节点格式无效或缺少必填连接参数。'
                        : (blockedCrossOriginProviders > 0
                            ? '上游包含跨域名嵌套 proxy-providers，请展开此源勾选「允许展开跨域名嵌套 Provider (@expand-providers)」'
                            : (unsafeNestedProviders > 0
                                ? '上游嵌套 proxy-providers 地址非安全公网 HTTPS 域名，已拦截'
                                : '来源未返回任何节点（响应为空或订阅已失效）。')));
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
                    effectiveUa: fetched.effectiveUa || sourceUa,
                    subscriptionUserinfo: fetched.subscriptionUserinfo || '',
                    includeNodePayloads: withPayloads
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
                    effectiveUa: fetched.effectiveUa || sourceUa,
                    subscriptionUserinfo: fetched.subscriptionUserinfo || '',
                    includeNodePayloads: withPayloads
                }));
            }
            continue;
        }

        const { proxies } = await parseLocalSegment(seg, sourceUa);
        if (withPayloads && proxies.length > 0) {
            const editorSlice = (proxies.length === 1 && seg.kind !== 'configDoc')
                ? rawInputLines.slice(Math.max(0, (seg.startLine || 1) - 1), Math.max(seg.startLine || 1, seg.endLine || 1)).join('\n').trim()
                : '';
            for (const p of proxies) {
                if (p && typeof p === 'object') {
                    p[RAW_PROXY_META_SYM] = {
                        origName: String(p.tag || p.name || '').trim(),
                        rawClash: null,
                        rawLine: editorSlice,
                        rawLabel: '编辑器原始源码'
                    };
                }
            }
        }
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
                directives: segDirectives,
                includeNodePayloads: withPayloads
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

    const { proxies: dedupedProxies, dedupedCount } = deduplicateProxies(filteredCandidates, {
        enabled: dedupe !== false
    });
    if (dedupedCount > 0) {
        warnings.push(`已自动合并去重 ${dedupedCount} 个连接参数完全相同的重复节点。`);
    }

    let allProxies = dedupedProxies;
    if (replace || rename) {
        const nextOriginMap = new WeakMap();
        const withRefs = dedupedProxies.map((p, idx) => ({ ...p, __origIdx: idx }));
        const named = applyNodeNamingTransforms(withRefs, { replace, rename }).proxies;
        allProxies = named.map((np) => {
            const orig = dedupedProxies[np.__origIdx];
            const origMeta = orig ? originMap.get(orig) : null;
            delete np.__origIdx;
            if (orig && orig[RAW_PROXY_META_SYM]) {
                np[RAW_PROXY_META_SYM] = orig[RAW_PROXY_META_SYM];
            }
            if (origMeta) nextOriginMap.set(np, origMeta);
            return np;
        });
        for (const np of allProxies) {
            const m = nextOriginMap.get(np);
            if (m) originMap.set(np, m);
        }
    }

    const protocolCounts = {};
    const regionCounts = {};
    let ssrOrSnellCount = 0;
    let vlessOrAnytlsCount = 0;

    for (const p of allProxies) {
        const summary = summarizeNodeSafe(p);
        protocolCounts[summary.protocol] = (protocolCounts[summary.protocol] || 0) + 1;
        regionCounts[summary.region] = (regionCounts[summary.region] || 0) + 1;
        if (['ssr', 'snell', 'mieru', 'sudoku', 'masque'].includes(p.type) || p.transport?.type === 'xhttp') ssrOrSnellCount++;
        if (['vless', 'anytls', 'ssr', 'wireguard', 'mieru', 'sudoku', 'masque'].includes(p.type)) vlessOrAnytlsCount++;
    }

    if (ssrOrSnellCount > 0) {
        warnings.push(`含 ${ssrOrSnellCount} 个 SSR/Snell/XHTTP/Mihomo 专属协议节点：Clash Meta 可正常使用，Sing-Box 输出会自动跳过不兼容协议。`);
    }
    if (vlessOrAnytlsCount > 0) {
        warnings.push(`含 ${vlessOrAnytlsCount} 个 VLESS/AnyTLS/SSR/WireGuard/Mihomo 专属节点：Surge 输出会将其标记为注释并从策略组排除。`);
    }

    const trafficSummary = aggregateSubscriptionUserinfos(
        sources.map(s => s.userinfo).filter(Boolean)
    )?.summary || null;
    const nodeCap = withPayloads ? 400 : 250;
    return {
        nodeCount: allProxies.length,
        dedupedCount,
        filteredInfoCount,
        excludedCount,
        protocolCounts,
        regionCounts,
        sources,
        nodes: allProxies.slice(0, nodeCap).map(p => summarizeNodeSafe(p, originMap.get(p), withPayloads)),
        warnings,
        ...(trafficSummary ? { trafficSummary } : {}),
        mode: mode === 'standard' ? 'standard' : 'custom'
    };
}

function pruneUndefinedDeep(val) {
    if (Array.isArray(val)) {
        return val
            .filter(item => item !== undefined)
            .map(item => pruneUndefinedDeep(item));
    }
    if (val && typeof val === 'object') {
        const out = {};
        for (const [k, v] of Object.entries(val)) {
            if (v !== undefined) {
                out[k] = pruneUndefinedDeep(v);
            }
        }
        return out;
    }
    return val;
}

function tryExtractRawEntriesMap(rawContent, isLocalEditor = false) {
    const byName = new Map();
    const ordered = [];
    const text = String(rawContent || '').trim();
    if (!text) return { label: isLocalEditor ? '编辑器原始源码' : '上游原始源码', byName, ordered };

    const lead = text.trimStart();

    // 1. Try JSON / JSONC (Sing-Box outbounds or single inline JSON proxy)
    if (lead.startsWith('{') || lead.startsWith('[') || lead.startsWith('/')) {
        try {
            const strippedJson = stripCommentsPreservingLines(text).trim();
            if (strippedJson.startsWith('{') || strippedJson.startsWith('[')) {
                const jsonDoc = JSON.parse(strippedJson);
                if (jsonDoc && typeof jsonDoc === 'object' && Array.isArray(jsonDoc.outbounds)) {
                    for (const ob of jsonDoc.outbounds) {
                        if (!ob || typeof ob !== 'object' || !ob.type) continue;
                        if (['direct', 'block', 'dns', 'selector', 'urltest'].includes(String(ob.type).toLowerCase())) continue;
                        const itemName = String(ob.tag || ob.name || '').trim();
                        const entry = {
                            lazyJsonObj: ob,
                            rawText: '',
                            clashObj: null
                        };
                        ordered.push(entry);
                        if (itemName && !byName.has(itemName)) byName.set(itemName, entry);
                    }
                    if (ordered.length > 0) {
                        return { label: isLocalEditor ? '编辑器原始 JSON' : '上游原始 JSON', byName, ordered };
                    }
                }
            }
        } catch {
            // Fall through to YAML / line scan
        }
    }

    // 2. Try YAML (slice out massive `rules:` first, and NEVER run yaml.dump in a loop!)
    if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(lead)) {
        try {
            const slicedYaml = sliceClashYamlSections(text, { proxiesOnly: true });
            const cleanedYaml = stripNonStandardYamlCommentsFast(slicedYaml).trim();
            const yamlDoc = yaml.load(cleanedYaml);
            const rawList = Array.isArray(yamlDoc)
                ? yamlDoc
                : (yamlDoc && typeof yamlDoc === 'object' && Array.isArray(yamlDoc.proxies) ? yamlDoc.proxies : null);
            if (Array.isArray(rawList) && rawList.length > 0) {
                for (const item of rawList) {
                    if (!item || typeof item !== 'object' || !item.type) continue;
                    const itemName = String(item.name || item.tag || '').trim();
                    const entry = {
                        lazyYamlObj: item,
                        rawText: '',
                        clashObj: item.name ? item : null
                    };
                    ordered.push(entry);
                    if (itemName && !byName.has(itemName)) byName.set(itemName, entry);
                }
                if (ordered.length > 0) {
                    return { label: isLocalEditor ? '编辑器原始 YAML' : '上游原始 YAML', byName, ordered };
                }
            }
        } catch {
            // Fall through to Base64 / line-level URI & Surge extraction
        }
    }

    // 3. Try Base64 decode if single compact base64 block without `://`
    const stripped = stripNonStandardYamlCommentsFast(text).trim();
    let candidateLinesText = text;
    let decodedFromBase64 = false;
    if (!/^[a-z][a-z0-9+.-]*:\/\//im.test(stripped) && !stripped.includes('=')) {
        try {
            const compact = stripped.replace(/\s+/g, '');
            if (compact.length >= 16 && /^[A-Za-z0-9+/=_-]+$/.test(compact)) {
                const normalizedB64 = compact.replace(/-/g, '+').replace(/_/g, '/');
                const padded = normalizedB64 + '='.repeat((4 - (normalizedB64.length % 4)) % 4);
                const decoded = decodeBase64(padded);
                if (decoded && (decoded.includes('://') || decoded.includes('='))) {
                    candidateLinesText = decoded;
                    decodedFromBase64 = true;
                }
            }
        } catch {
            // Keep original text
        }
    }

    const subSegs = splitMixedInput(candidateLinesText);
    for (const s of subSegs) {
        if (s.kind === 'remote') continue;
        const snippet = String(s.raw || '').trim();
        if (!snippet) continue;
        const entry = { rawText: snippet, clashObj: null };
        ordered.push(entry);
        if (s.kind === 'uri') {
            const hashIdx = snippet.indexOf('#');
            if (hashIdx > 0 && hashIdx < snippet.length - 1) {
                try {
                    const decodedTag = decodeURIComponent(snippet.slice(hashIdx + 1).trim());
                    if (decodedTag && !byName.has(decodedTag)) byName.set(decodedTag, entry);
                } catch {
                    const rawTag = snippet.slice(hashIdx + 1).trim();
                    if (rawTag && !byName.has(rawTag)) byName.set(rawTag, entry);
                }
            }
        } else if (s.kind === 'surgeLine') {
            const eqIdx = snippet.indexOf('=');
            if (eqIdx > 0) {
                const surgeTag = snippet.slice(0, eqIdx).trim();
                if (surgeTag && !byName.has(surgeTag)) byName.set(surgeTag, entry);
            }
        }
    }

    const label = decodedFromBase64
        ? 'Base64 解码原始节点'
        : (isLocalEditor ? '编辑器原始源码' : '上游原始节点');
    return { label, byName, ordered };
}

/**
 * Inspect and format the multi-format source code of a single clicked node in `节点体检`.
 * Targets `sourceIndex` directly first so sibling remote subscriptions are not re-fetched.
 */
export async function resolveNodeSourceDetail(inputString, {
    mode = 'custom',
    userAgent,
    sourceIndex = 0,
    nodeName = '',
    nodeOrdinal = -1
} = {}) {
    const trimmed = (inputString || '').trim();
    const activeTrimmed = stripCommentsPreservingLines(inputString || '').trim();
    if (!trimmed || !activeTrimmed) {
        throw new ServiceError('输入内容为空，无法读取节点源码', 400);
    }

    const targetName = String(nodeName || '').trim();
    const targetSourceIdx = Number(sourceIndex) || 0;
    const targetOrdinal = Number.isInteger(Number(nodeOrdinal)) ? Number(nodeOrdinal) : -1;

    const globalUpstreamUa = resolveUpstreamUserAgent({
        explicitUa: userAgent,
        fallbackUa: DEFAULT_UPSTREAM_USER_AGENT
    });

    const segments = splitMixedInput(inputString);
    if (segments.length === 0) {
        throw new ServiceError('未识别到有效输入源', 404);
    }

    const rawInputLines = String(inputString).split(/\r?\n/);
    const candidateIndices = [];
    if (targetSourceIdx >= 1 && targetSourceIdx <= segments.length) {
        candidateIndices.push(targetSourceIdx - 1);
    }
    for (let i = 0; i < segments.length; i++) {
        if (i !== targetSourceIdx - 1) candidateIndices.push(i);
    }

    const buildDetailPayload = ({ proxy, rawEntry, rawLabel, seg, segIdx1 }) => {
        const finalName = String(proxy.tag || proxy.name || targetName || '未命名节点').trim();
        const summary = summarizeNodeSafe(proxy);
        const normalizedForBuilders = proxy.tag ? { ...proxy, tag: finalName } : { ...proxy, name: finalName, tag: finalName };

        let clashYaml = '';
        try {
            let clashObj = null;
            if (rawEntry?.clashObj) {
                clashObj = { ...pruneUndefinedDeep(rawEntry.clashObj), name: finalName };
            } else if (!proxy.tag && proxy.name && proxy.type) {
                clashObj = { ...pruneUndefinedDeep(proxy), name: finalName };
            } else {
                const converted = SHARED_CLASH_CONVERTER.convertProxy(normalizedForBuilders);
                if (converted) clashObj = pruneUndefinedDeep(converted);
            }
            if (clashObj) {
                clashYaml = yaml.dump([clashObj], { lineWidth: -1, noRefs: true }).trim();
            }
        } catch {
            clashYaml = '';
        }

        let singboxJson = '';
        try {
            if (proxy.tag || proxy.server_port !== undefined) {
                const sbObj = SHARED_SINGBOX_CONVERTER.convertProxy(normalizedForBuilders);
                if (sbObj) {
                    singboxJson = JSON.stringify(pruneUndefinedDeep(sbObj), null, 2);
                }
            }
        } catch {
            singboxJson = '';
        }

        let shareUri = '';
        try {
            if (proxy.tag || proxy.server_port !== undefined) {
                shareUri = proxyToUri(normalizedForBuilders) || '';
            }
        } catch {
            shareUri = '';
        }

        let surgeLine = '';
        try {
            if (proxy.tag || proxy.server_port !== undefined) {
                const rawSurge = SHARED_SURGE_CONVERTER.convertProxy(normalizedForBuilders);
                if (typeof rawSurge === 'string' && rawSurge.trim() && !rawSurge.trim().startsWith('#')) {
                    surgeLine = rawSurge.trim();
                }
            }
        } catch {
            surgeLine = '';
        }

        let materializedEntryRaw = rawEntry?.rawText || '';
        if (!materializedEntryRaw && rawEntry?.lazyYamlObj) {
            materializedEntryRaw = yaml.dump([pruneUndefinedDeep(rawEntry.lazyYamlObj)], { lineWidth: -1, noRefs: true }).trim();
        } else if (!materializedEntryRaw && rawEntry?.lazyJsonObj) {
            materializedEntryRaw = JSON.stringify(pruneUndefinedDeep(rawEntry.lazyJsonObj), null, 2);
        }

        const fallbackEditorSlice = seg.kind !== 'remote'
            ? rawInputLines.slice(Math.max(0, (seg.startLine || 1) - 1), Math.max(seg.startLine || 1, seg.endLine || 1)).join('\n').trim()
            : '';

        const rawText = (materializedEntryRaw && materializedEntryRaw.trim())
            || fallbackEditorSlice
            || clashYaml
            || shareUri
            || singboxJson;

        return {
            name: finalName,
            protocol: summary.protocol,
            region: summary.region,
            transport: summary.transport,
            security: summary.security,
            sourceIndex: segIdx1,
            sourceKind: seg.kind,
            sourceKindLabel: SOURCE_KIND_LABELS[seg.kind] || '输入源',
            startLine: seg.startLine,
            endLine: seg.endLine,
            rawFormatLabel: rawLabel || (seg.kind === 'remote' ? '上游原始节点' : '编辑器原始源码'),
            formats: {
                raw: rawText,
                clash: clashYaml,
                singbox: singboxJson,
                uri: shareUri,
                surge: surgeLine
            }
        };
    };

    for (const segZeroIdx of candidateIndices) {
        const seg = segments[segZeroIdx];
        const segIdx1 = segZeroIdx + 1;
        const segDirectives = seg.directives || null;
        const sourceUa = resolveUpstreamUserAgent({
            sourceDirectives: segDirectives,
            explicitUa: globalUpstreamUa,
            fallbackUa: DEFAULT_UPSTREAM_USER_AGENT
        });

        let rawSourceContent = '';
        let segCandidates = [];
        let parsedClashRawList = null;

        if (seg.kind === 'remote') {
            if (!isSafeRemoteSubscriptionUrl(seg.raw)) continue;
            const fetchOpts = { returnError: true };
            if (segDirectives?.headers && Object.keys(segDirectives.headers).length > 0) {
                fetchOpts.headers = segDirectives.headers;
            }
            if (segDirectives?.redirect === 'manual') {
                fetchOpts.redirect = 'manual';
            }
            const fetched = await fetchSubscriptionWithFormat(seg.raw, sourceUa, fetchOpts);
            if (!fetched || fetched.errorReason || !fetched.content) continue;
            rawSourceContent = fetched.content;

            const parsed = parseSubscriptionContent(rawSourceContent, { proxiesOnly: true, includeRawProxies: true });
            if (parsed && typeof parsed === 'object' && Array.isArray(parsed.proxies)) {
                segCandidates.push(...parsed.proxies);
                if (parsed.type === 'yamlConfig' && Array.isArray(parsed.rawProxies)) {
                    parsedClashRawList = parsed.rawProxies;
                }
            } else {
                for (const rSeg of splitMixedInput(rawSourceContent)) {
                    if (rSeg.kind === 'remote') continue;
                    const localRes = await parseLocalSegment(rSeg, sourceUa);
                    segCandidates.push(...localRes.proxies);
                }
            }
        } else {
            rawSourceContent = rawInputLines
                .slice(Math.max(0, (seg.startLine || 1) - 1), Math.max(seg.startLine || 1, seg.endLine || 1))
                .join('\n');
            const { proxies } = await parseLocalSegment(seg, sourceUa);
            segCandidates.push(...proxies);
        }

        // Fast reuse of already-parsed YAML proxies without running yaml.load a second time
        const rawMapInfo = parsedClashRawList
            ? {
                label: seg.kind === 'remote' ? '上游原始 YAML' : '编辑器原始 YAML',
                byName: new Map(parsedClashRawList.map(item => [String(item?.name || '').trim(), { lazyYamlObj: item, clashObj: item }])),
                ordered: parsedClashRawList.map(item => ({ lazyYamlObj: item, clashObj: item }))
            }
            : tryExtractRawEntriesMap(rawSourceContent, seg.kind !== 'remote');

        const validRaw = segCandidates.filter(isValidProxyNode);

        const rawRefSymbol = Symbol('rawEntryRef');
        const taggedValidRaw = validRaw.map((p, idx) => {
            const origName = String(p.tag || p.name || '').trim();
            const rawEntry = (origName && rawMapInfo.byName.get(origName)) || rawMapInfo.ordered[idx] || null;
            return { ...p, [rawRefSymbol]: rawEntry };
        });

        const { proxies: transformedProxies } = applyPerSourceTransforms(taggedValidRaw, segDirectives);

        let matched = null;
        if (targetOrdinal >= 0 && targetOrdinal < transformedProxies.length) {
            const candidateAtOrd = transformedProxies[targetOrdinal];
            const candName = String(candidateAtOrd.tag || candidateAtOrd.name || '').trim();
            if (!targetName || candName === targetName) {
                matched = candidateAtOrd;
            }
        }
        if (!matched && targetName) {
            matched = transformedProxies.find(p => String(p.tag || p.name || '').trim() === targetName) || null;
        }
        if (!matched && !targetName && targetOrdinal >= 0 && transformedProxies[targetOrdinal]) {
            matched = transformedProxies[targetOrdinal];
        }

        if (matched) {
            return buildDetailPayload({
                proxy: matched,
                rawEntry: matched[rawRefSymbol] || null,
                rawLabel: rawMapInfo.label,
                seg,
                segIdx1
            });
        }
    }

    // Fallback for Mihomo-native inline proxies (e.g. mieru/ssh in inline mode)
    if (mode === 'inline' || mode === 'smart') {
        const inlineRes = await inspectInlineSources(inputString, {
            dedupe: false,
            filterInfoNodes: false,
            userAgent: globalUpstreamUa
        });
        const targetGroup = (inlineRes.results || []).find(r => !targetSourceIdx || r.index === targetSourceIdx);
        const pool = targetGroup ? (targetGroup.proxies || []) : (inlineRes.proxies || []);
        const foundInline = (targetOrdinal >= 0 && pool[targetOrdinal] && (!targetName || pool[targetOrdinal].name === targetName))
            ? pool[targetOrdinal]
            : pool.find(p => p.name === targetName);
        if (foundInline) {
            const segIdx1 = targetGroup?.index || targetSourceIdx || 1;
            const seg = segments[segIdx1 - 1] || { kind: 'raw', startLine: 1, endLine: 1 };
            return buildDetailPayload({
                proxy: foundInline,
                rawEntry: {
                    rawText: yaml.dump([pruneUndefinedDeep(foundInline)], { lineWidth: -1, noRefs: true }).trim(),
                    clashObj: foundInline
                },
                rawLabel: seg.kind === 'remote' ? '上游原始 YAML' : '编辑器原始 YAML',
                seg,
                segIdx1
            });
        }
    }

    throw new ServiceError(`未找到节点「${targetName || `#${targetOrdinal + 1}`}」的源码（可能输入已变更，请重新点击节点体检）`, 404);
}
