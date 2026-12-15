import { splitMixedInput, parseLocalSegment } from '../parsers/mixedInputParser.js';
import { ProxyParser } from '../parsers/ProxyParser.js';
import { fetchSubscriptionWithFormat } from '../parsers/subscription/httpSubscriptionFetcher.js';
import { parseSubscriptionContent } from '../parsers/subscription/subscriptionContentParser.js';
import { proxyToUri } from '../parsers/proxyToUri.js';
import { decodeBase64, parseCountryFromNodeName } from '../utils.js';
import { buildClashProfile } from '../profiles/smartClash.js';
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

function normalizeProtocolLabel(type) {
    const key = String(type || 'unknown').toLowerCase();
    return PROTOCOL_DISPLAY[key] || key.toUpperCase();
}

function summarizeNodeSafe(proxy) {
    const name = String(proxy.tag || proxy.name || proxy.type || 'Unnamed').trim();
    const protocol = normalizeProtocolLabel(proxy.type);
    const country = parseCountryFromNodeName(name);
    const transport = proxy.transport?.type || proxy.network || (['hysteria2', 'hysteria', 'tuic', 'wireguard'].includes(proxy.type) ? 'udp' : 'tcp');
    const hasReality = Boolean(proxy.tls?.reality?.enabled || proxy['reality-opts']);
    const hasTls = hasReality || Boolean(proxy.tls?.enabled || proxy.tls === true || ['trojan', 'hysteria2', 'hysteria', 'tuic', 'anytls'].includes(proxy.type));

    // Never expose server host/IP, port, passwords, UUIDs, or subscription tokens.
    return {
        name,
        protocol,
        region: country ? `${country.emoji} ${country.code}` : '🌐 OTHER',
        transport: String(transport).toUpperCase(),
        security: hasReality ? 'REALITY' : (hasTls ? 'TLS' : 'NONE')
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
            nodes: [],
            warnings: ['输入内容为空'],
            mode
        };
    }

    if (mode === 'inline' || mode === 'smart') {
        const result = await buildClashProfile(trimmed, mode);
        const rawProxies = result.config?.proxies || [];
        const nodes = rawProxies.slice(0, 120).map(summarizeNodeSafe);
        const protocolCounts = {};
        const regionCounts = {};
        for (const p of rawProxies) {
            const summary = summarizeNodeSafe(p);
            protocolCounts[summary.protocol] = (protocolCounts[summary.protocol] || 0) + 1;
            regionCounts[summary.region] = (regionCounts[summary.region] || 0) + 1;
        }
        return {
            nodeCount: result.nodeCount,
            dedupedCount: 0,
            protocolCounts,
            regionCounts,
            nodes,
            warnings: result.warnings || [],
            mode: result.mode,
            policyRevision: result.policyRevision || null
        };
    }

    // Standard multi-client mode preview
    const rawCandidates = [];
    const warnings = [];
    const segments = splitMixedInput(trimmed);

    for (let i = 0; i < segments.length; i++) {
        const seg = segments[i];
        if (seg.kind === 'remote') {
            const fetched = await fetchSubscriptionWithFormat(seg.raw, userAgent);
            if (!fetched) {
                warnings.push(`来源 ${i + 1}（远程订阅）：拉取失败或响应超时`);
                continue;
            }
            const parsed = parseSubscriptionContent(fetched.content);
            if (parsed && typeof parsed === 'object' && Array.isArray(parsed.proxies)) {
                rawCandidates.push(...parsed.proxies);
            } else {
                let count = 0;
                for (const rSeg of splitMixedInput(fetched.content)) {
                    if (rSeg.kind === 'remote') continue;
                    const localRes = await parseLocalSegment(rSeg, userAgent);
                    count += localRes.proxies.length;
                    rawCandidates.push(...localRes.proxies);
                }
                if (count === 0) {
                    warnings.push(`来源 ${i + 1}（远程订阅）：未解析出有效节点`);
                }
            }
            continue;
        }

        const { proxies } = await parseLocalSegment(seg, userAgent);
        if (proxies.length === 0) {
            warnings.push(`第 ${i + 1} 项输入未能识别为支持的代理节点或订阅`);
        } else {
            rawCandidates.push(...proxies);
        }
    }

    const validProxies = rawCandidates.filter(isValidProxyNode);
    const skippedInvalidCount = rawCandidates.length - validProxies.length;
    if (skippedInvalidCount > 0) {
        warnings.push(`已自动跳过 ${skippedInvalidCount} 个字段缺失或端口无效的损坏节点。`);
    }

    const { proxies: allProxies, dedupedCount } = deduplicateProxies(validProxies);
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
        nodes: allProxies.slice(0, 120).map(summarizeNodeSafe),
        warnings,
        mode: 'standard'
    };
}
