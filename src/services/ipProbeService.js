import { ServiceError } from './errors.js';
import { splitMixedInput, parseLocalSegment } from '../parsers/mixedInputParser.js';
import { fetchSubscriptionWithFormat, isSafeRemoteSubscriptionUrl } from '../parsers/subscription/httpSubscriptionFetcher.js';
import { parseSubscriptionContent } from '../parsers/subscription/subscriptionContentParser.js';
import { stripCommentsPreservingLines } from '../utils/commentProcessor.js';
import {
    DEFAULT_UPSTREAM_USER_AGENT,
    applyPerSourceTransforms,
    resolveUpstreamUserAgent
} from '../parsers/sourceDirectives.js';
import { isValidProxyNode } from '../builders/helpers/proxyHelpers.js';

const PROBE_CACHE_TTL_MS = 5 * 60 * 1000;
const MAX_PROBE_CACHE_ENTRIES = 256;
const PROBE_USER_AGENT = 'SubSinker-IPProbe/1.0';

const CF_DOH_ENDPOINT = ['https:', '', 'cloudflare-dns.com', 'dns-query'].join('/');
const IPSB_API_BASE = ['https:', '', 'api.ip.sb', 'geoip'].join('/');
const IPSB_WEB_BASE = ['https:', '', 'ip.sb', 'ip'].join('/');
const IPXAL_BASE = ['https:', '', 'ipx.al'].join('/');

const probeCache = new Map();

export function resetIpProbeCacheForTest() {
    probeCache.clear();
}

function pruneProbeCache() {
    const now = Date.now();
    for (const [k, entry] of probeCache) {
        if (now - entry.ts > PROBE_CACHE_TTL_MS) {
            probeCache.delete(k);
        }
    }
    while (probeCache.size > MAX_PROBE_CACHE_ENTRIES) {
        const oldest = probeCache.keys().next().value;
        if (oldest === undefined) break;
        probeCache.delete(oldest);
    }
}

function normalizeHostInput(rawHost) {
    if (typeof rawHost !== 'string') return '';
    let host = rawHost.trim();
    if (!host) return '';
    if (host.startsWith('[') && host.endsWith(']')) {
        host = host.slice(1, -1).trim();
    }
    return host;
}

export function isIpv4Literal(host) {
    if (!/^\d{1,3}(?:\.\d{1,3}){3}$/.test(host)) return false;
    const parts = host.split('.').map(Number);
    return parts.every(n => Number.isInteger(n) && n >= 0 && n <= 255);
}

export function isIpv6Literal(host) {
    if (!host || !host.includes(':')) return false;
    return /^[0-9a-fA-F:.]+$/.test(host);
}

export function isPublicIpv4(ip) {
    if (!isIpv4Literal(ip)) return false;
    const [a, b, c] = ip.split('.').map(Number);
    if (a === 0 || a === 10 || a === 127) return false;
    if (a === 100 && b >= 64 && b <= 127) return false; // CGNAT 100.64.0.0/10
    if (a === 169 && b === 254) return false; // Link-local 169.254.0.0/16
    if (a === 172 && b >= 16 && b <= 31) return false; // RFC1918 172.16.0.0/12
    if (a === 192 && b === 0 && (c === 0 || c === 2)) return false; // IETF / TEST-NET-1
    if (a === 192 && b === 168) return false; // RFC1918 192.168.0.0/16
    if (a === 198 && (b === 18 || b === 19)) return false; // Benchmark 198.18.0.0/15
    if (a === 198 && b === 51 && c === 100) return false; // TEST-NET-2
    if (a === 203 && b === 0 && c === 113) return false; // TEST-NET-3
    if (a >= 224) return false; // Multicast & Reserved 224.0.0.0/4+
    return true;
}

export function isPublicIpv6(ip) {
    const norm = normalizeHostInput(ip).toLowerCase();
    if (!isIpv6Literal(norm)) return false;
    if (norm === '::' || norm === '::1') return false;
    if (norm.startsWith('fc') || norm.startsWith('fd')) return false; // Unique local fc00::/7
    if (/^fe[89ab]/i.test(norm)) return false; // Link-local fe80::/10
    if (norm.startsWith('ff')) return false; // Multicast ff00::/8
    if (norm.startsWith('2001:db8:')) return false; // Documentation
    if (norm.startsWith('::ffff:')) {
        const v4Part = norm.slice(7);
        if (isIpv4Literal(v4Part)) return isPublicIpv4(v4Part);
        return false;
    }
    return true;
}

export function isPublicIpAddress(ip) {
    const norm = normalizeHostInput(ip);
    if (isIpv4Literal(norm)) return isPublicIpv4(norm);
    if (isIpv6Literal(norm)) return isPublicIpv6(norm);
    return false;
}

export function isSafeDomainTarget(host) {
    const norm = normalizeHostInput(host).toLowerCase();
    if (!norm || norm.length > 253) return false;
    if (norm === 'localhost' || norm.endsWith('.localhost')) return false;
    if (
        norm.endsWith('.local') ||
        norm.endsWith('.internal') ||
        norm.endsWith('.lan') ||
        norm.endsWith('.home') ||
        norm.endsWith('.arpa')
    ) {
        return false;
    }
    if (!/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i.test(norm)) {
        return false;
    }
    return true;
}

const IP_TYPE_LABELS = {
    residential: '住宅家宽',
    isp: '运营商宽带',
    mobile: '移动蜂窝',
    business: '商业宽带',
    hosting: '机房托管',
    datacenter: '机房托管',
    education: '教育学术',
    government: '政务机构',
    cdn: 'CDN 任播',
    anycast: 'CDN 任播',
    reserved: '保留地址'
};

function classifyHeuristicIpType(orgText = '') {
    const text = String(orgText || '').toLowerCase();
    if (!text) return { ipType: 'unknown', ipTypeLabel: '未知类型' };
    if (/(cloudflare|akamai|fastly|cloudfront|cdn|edgecast|incapsula)/i.test(text)) {
        return { ipType: 'hosting', ipTypeLabel: '机房 / CDN' };
    }
    if (/(amazon|aws|google|microsoft|azure|digitalocean|linode|akamai connected|vultr|hetzner|ovh|choopa|contabo|oracle|alibaba|aliyun|tencent|huawei|dmit|bandwagon|it7|racknerd|zenlayer|cogent|leaseweb|equinix|multacom|sharktech|psychz|misaka|kirino|nearoute|xtom|host|datacenter|cloud|vps|server)/i.test(text)) {
        return { ipType: 'hosting', ipTypeLabel: '机房托管' };
    }
    if (/(mobile|wireless|cellular|docomo|softbank|kddi|t-mobile|verizon wireless|vodafone|csl|smartone)/i.test(text)) {
        return { ipType: 'mobile', ipTypeLabel: '移动蜂窝' };
    }
    if (/(telecom|communications|broadband|hinet|chunghwa|hkt|pccw|ntt|ocn|so-net|comcast|charter|spectrum|verizon|at&t|bt |deutsche telekom|orange|telefonica|singtel|starhub|kt corp|sk broadband|lg uplus|unicom|chinanet|cmcc)/i.test(text)) {
        return { ipType: 'isp', ipTypeLabel: '运营商宽带' };
    }
    return { ipType: 'unknown', ipTypeLabel: '待确认' };
}

function mapIpTypeLabel(rawType, pseudoResi = false) {
    const key = String(rawType || '').trim().toLowerCase();
    const base = IP_TYPE_LABELS[key] || (key ? key.toUpperCase() : '未知类型');
    return pseudoResi ? `${base} (疑似伪家宽)` : base;
}

function computeGradeFromScore(score) {
    const n = Number(score);
    if (!Number.isFinite(n)) return '';
    if (n >= 85) return '极佳 (A+)';
    if (n >= 70) return '良好 (A)';
    if (n >= 50) return '一般 (B)';
    if (n >= 30) return '较差 (C)';
    return '高风险 (D)';
}

async function resolveDomainViaDoh(domain, fetchImpl) {
    const endpoints = [
        `${CF_DOH_ENDPOINT}?name=${encodeURIComponent(domain)}&type=A`,
        `${CF_DOH_ENDPOINT}?name=${encodeURIComponent(domain)}&type=AAAA`
    ];
    const ips = [];

    const results = await Promise.allSettled(endpoints.map(async (url) => {
        const res = await fetchImpl(url, {
            method: 'GET',
            headers: {
                Accept: 'application/dns-json',
                'User-Agent': PROBE_USER_AGENT
            },
            signal: AbortSignal.timeout(4000)
        });
        if (!res.ok) return [];
        const data = await res.json();
        return Array.isArray(data?.Answer) ? data.Answer : [];
    }));

    for (const r of results) {
        if (r.status !== 'fulfilled') continue;
        for (const ans of r.value) {
            if ((ans?.type === 1 || ans?.type === 28) && typeof ans.data === 'string') {
                const candidate = normalizeHostInput(ans.data);
                if ((isIpv4Literal(candidate) || isIpv6Literal(candidate)) && !ips.includes(candidate)) {
                    ips.push(candidate);
                }
            }
        }
    }

    return ips;
}

async function fetchIpSbGeo(ip, fetchImpl) {
    const url = `${IPSB_API_BASE}/${encodeURIComponent(ip)}`;
    const res = await fetchImpl(url, {
        method: 'GET',
        headers: {
            Accept: 'application/json',
            'User-Agent': PROBE_USER_AGENT
        },
        signal: AbortSignal.timeout(5000)
    });
    if (!res.ok) {
        throw new Error(`ip.sb HTTP ${res.status}`);
    }
    const data = await res.json();
    if (!data || typeof data !== 'object' || !data.ip) {
        throw new Error('ip.sb 返回空数据');
    }
    return data;
}

async function fetchIpxAlReport(target, fetchImpl) {
    const url = `${IPXAL_BASE}/${encodeURIComponent(target)}/json`;
    const res = await fetchImpl(url, {
        method: 'GET',
        headers: {
            Accept: 'application/json',
            'User-Agent': PROBE_USER_AGENT
        },
        signal: AbortSignal.timeout(7500)
    });
    if (!res.ok) {
        throw new Error(`ipx.al HTTP ${res.status}`);
    }
    const data = await res.json();
    if (!data || typeof data !== 'object' || !data.ip) {
        throw new Error('ipx.al 返回格式无效');
    }
    return data;
}

/**
 * Extract the server host/IP of a specific node when the caller does not pass `host` directly.
 */
export async function resolveNodeHostFromConfig(inputString, {
    userAgent,
    sourceIndex = 0,
    nodeName = '',
    nodeOrdinal = -1
} = {}) {
    const cleaned = stripCommentsPreservingLines(inputString || '').trim();
    if (!cleaned) {
        throw new ServiceError('输入内容为空，无法提取节点地址', 400);
    }
    const segments = splitMixedInput(inputString);
    if (!segments.length) {
        throw new ServiceError('未识别到有效输入源', 404);
    }
    const globalUa = resolveUpstreamUserAgent({
        explicitUa: userAgent,
        fallbackUa: DEFAULT_UPSTREAM_USER_AGENT
    });

    const targetIdx = Number(sourceIndex) || 0;
    const targetOrd = Number.isInteger(Number(nodeOrdinal)) ? Number(nodeOrdinal) : -1;
    const targetName = String(nodeName || '').trim();

    const order = [];
    if (targetIdx >= 1 && targetIdx <= segments.length) order.push(targetIdx - 1);
    for (let i = 0; i < segments.length; i++) {
        if (i !== targetIdx - 1) order.push(i);
    }

    for (const idx of order) {
        const seg = segments[idx];
        const segDir = seg.directives || null;
        const sourceUa = resolveUpstreamUserAgent({
            sourceDirectives: segDir,
            explicitUa: globalUa,
            fallbackUa: DEFAULT_UPSTREAM_USER_AGENT
        });
        let candidates = [];
        if (seg.kind === 'remote') {
            if (!isSafeRemoteSubscriptionUrl(seg.raw)) continue;
            const fetched = await fetchSubscriptionWithFormat(seg.raw, sourceUa, { returnError: true });
            if (!fetched || fetched.errorReason || !fetched.content) continue;
            const parsed = parseSubscriptionContent(fetched.content, { proxiesOnly: true });
            if (parsed && Array.isArray(parsed.proxies)) {
                candidates = parsed.proxies;
            } else {
                for (const rSeg of splitMixedInput(fetched.content)) {
                    if (rSeg.kind === 'remote') continue;
                    const localRes = await parseLocalSegment(rSeg, sourceUa);
                    candidates.push(...localRes.proxies);
                }
            }
        } else {
            const localRes = await parseLocalSegment(seg, sourceUa);
            candidates = localRes.proxies;
        }

        const valid = candidates.filter(isValidProxyNode);
        const { proxies } = applyPerSourceTransforms(valid, segDir);
        let matched = null;
        if (targetOrd >= 0 && targetOrd < proxies.length) {
            const cand = proxies[targetOrd];
            const nm = String(cand.tag || cand.name || '').trim();
            if (!targetName || nm === targetName) matched = cand;
        }
        if (!matched && targetName) {
            matched = proxies.find(p => String(p.tag || p.name || '').trim() === targetName) || null;
        }
        if (!matched && !targetName && targetOrd >= 0 && proxies[targetOrd]) {
            matched = proxies[targetOrd];
        }
        if (matched && matched.server) {
            return String(matched.server).trim();
        }
    }

    throw new ServiceError('未能定位该节点的服务器地址', 404);
}

/**
 * Probe a node's server IP/domain via Cloudflare DoH + `ip.sb` + `ipx.al`,
 * returning unified IP geolocation, ASN/ISP, purity/health score, residential/hosting type,
 * native/broadcast verdict, and risk/DNSBL breakdown.
 */
export async function probeTargetIpQuality(rawHost, options = {}) {
    const fetchImpl = options.fetchImpl || fetch;
    const bypassCache = Boolean(options.bypassCache);
    const host = normalizeHostInput(rawHost);

    if (!host) {
        throw new ServiceError('缺少待探查的节点服务器地址', 400);
    }

    const isDirectIp = isIpv4Literal(host) || isIpv6Literal(host);
    if (isDirectIp) {
        if (!isPublicIpAddress(host)) {
            throw new ServiceError('目标地址属于内网、回环或保留网段，已拒绝探查', 400);
        }
    } else if (!isSafeDomainTarget(host)) {
        throw new ServiceError('目标节点域名格式无效或属于非公网域名', 400);
    }

    pruneProbeCache();
    const cacheKey = host.toLowerCase();
    if (!bypassCache && probeCache.has(cacheKey)) {
        return { ...probeCache.get(cacheKey).value, cached: true };
    }

    let resolvedIps = [];
    let primaryIp = isDirectIp ? host : '';

    if (!isDirectIp) {
        resolvedIps = await resolveDomainViaDoh(host, fetchImpl);
        if (resolvedIps.length > 0) {
            const unsafeIp = resolvedIps.find(ip => !isPublicIpAddress(ip));
            if (unsafeIp) {
                throw new ServiceError('该域名解析结果包含内网或保留地址，已拦截探查', 400);
            }
            primaryIp = resolvedIps[0];
        }
    } else {
        resolvedIps = [host];
    }

    const queryTargetForIpx = primaryIp || host;
    const [ipSbSettled, ipxSettled] = await Promise.allSettled([
        primaryIp ? fetchIpSbGeo(primaryIp, fetchImpl) : Promise.reject(new Error('域名尚未解析出直连 IP')),
        fetchIpxAlReport(queryTargetForIpx, fetchImpl)
    ]);

    const ipSb = ipSbSettled.status === 'fulfilled' ? ipSbSettled.value : null;
    const ipx = ipxSettled.status === 'fulfilled' ? ipxSettled.value : null;

    // If DoH failed earlier but ipx.al resolved the domain, validate its returned IP against SSRF rules
    if (!primaryIp && ipx?.ip) {
        if (!isPublicIpAddress(ipx.ip)) {
            throw new ServiceError('目标解析地址非公网 IP，已拒绝返回', 400);
        }
        primaryIp = ipx.ip;
        resolvedIps = [ipx.ip];
    }

    if (!ipSb && !ipx) {
        const errReasons = [
            ipSbSettled.status === 'rejected' ? ipSbSettled.reason?.message : '',
            ipxSettled.status === 'rejected' ? ipxSettled.reason?.message : ''
        ].filter(Boolean).join('；');
        throw new ServiceError(`探查节点 IP 质量失败（${errReasons || '上游情报源超时'}）`, 502);
    }

    const finalIp = ipx?.ip || ipSb?.ip || primaryIp;
    const asn = ipx?.asn || ipSb?.asn || null;
    const org = ipx?.org || ipSb?.asn_organization || ipSb?.organization || ipSb?.isp || '';
    const isp = ipSb?.isp || ipSb?.organization || ipx?.org || '';
    const countryCode = ipx?.location?.country || ipSb?.country_code || '';
    const countryName = ipSb?.country || countryCode || '';
    const region = ipSb?.region || '';
    const city = ipx?.location?.city || ipSb?.city || '';
    const timezone = ipx?.location?.timezone || ipSb?.timezone || '';

    const providers = [];
    if (ipSb) providers.push('ip.sb');
    if (ipx) providers.push('ipx.al');

    const rawType = ipx?.type?.verdict || ipx?.health?.ipType || '';
    const pseudoResi = Boolean(ipx?.type?.pseudoResi);
    const heuristicType = classifyHeuristicIpType(`${org} ${isp}`);
    const ipType = rawType || heuristicType.ipType;
    const ipTypeLabel = rawType ? mapIpTypeLabel(rawType, pseudoResi) : heuristicType.ipTypeLabel;

    const score = Number.isFinite(Number(ipx?.health?.score)) ? Number(ipx.health.score) : null;
    const grade = ipx?.health?.grade
        ? `${ipx.health.grade}${score !== null ? ` (${score >= 85 ? 'A+' : score >= 70 ? 'A' : score >= 50 ? 'B' : score >= 30 ? 'C' : 'D'})` : ''}`
        : (score !== null ? computeGradeFromScore(score) : '');

    const nativeVerdict = ipx?.native?.verdict || '';
    const nativeLabel = nativeVerdict === 'native'
        ? '原生 IP'
        : (nativeVerdict === 'broadcast' ? '广播 IP' : '');
    const regCountry = ipx?.native?.regCountry || '';
    const useCountry = ipx?.native?.useCountry || countryCode || '';

    const dnsblList = Array.isArray(ipx?.dnsbl?.list) ? ipx.dnsbl.list : [];
    const dnsblTotal = dnsblList.length;
    const dnsblHits = dnsblList.filter(item => item && item.status && item.status !== 'clean').length;

    const healthSignals = Array.isArray(ipx?.health?.items)
        ? ipx.health.items
            .filter(item => item && typeof item.label === 'string' && item.label.trim())
            .slice(0, 8)
            .map(item => ({
                label: item.label.trim(),
                pts: Number(item.pts) || 0,
                src: item.src || '',
                code: item.code || '',
                isRisk: (Number(item.pts) || 0) < 0
            }))
        : [];

    const humanPct = Number.isFinite(Number(ipx?.network?.humanPct))
        ? Number(ipx.network.humanPct)
        : null;

    const report = {
        ok: true,
        host,
        isDomain: !isDirectIp,
        ip: finalIp,
        resolvedIps: resolvedIps.length > 0 ? resolvedIps.slice(0, 6) : (finalIp ? [finalIp] : []),
        version: isIpv6Literal(finalIp) ? 6 : 4,
        asn,
        org,
        isp,
        hostname: ipx?.hostname || '',
        location: {
            countryCode,
            countryName,
            region,
            city,
            timezone
        },
        purity: {
            available: Boolean(ipx),
            source: ipx ? 'ipx.al' : 'ip.sb-heuristic',
            score,
            grade,
            ipType,
            ipTypeLabel,
            pseudoResi,
            nativeVerdict,
            nativeLabel,
            regCountry,
            useCountry,
            dnsblHits: dnsblTotal > 0 ? dnsblHits : null,
            dnsblTotal: dnsblTotal > 0 ? dnsblTotal : null,
            humanPct,
            signals: healthSignals
        },
        ipSbSummary: ipSb
            ? {
                ip: ipSb.ip,
                countryCode: ipSb.country_code || '',
                country: ipSb.country || '',
                city: ipSb.city || '',
                asn: ipSb.asn || null,
                isp: ipSb.isp || ipSb.organization || ''
            }
            : null,
        providers,
        externalLinks: finalIp
            ? {
                ipxAl: `${IPXAL_BASE}/${encodeURIComponent(finalIp)}`,
                ipSb: `${IPSB_WEB_BASE}/${encodeURIComponent(finalIp)}`
            }
            : null,
        probedAt: Date.now()
    };

    probeCache.set(cacheKey, { ts: Date.now(), value: report });
    if (finalIp && finalIp.toLowerCase() !== cacheKey) {
        probeCache.set(finalIp.toLowerCase(), { ts: Date.now(), value: report });
    }
    return report;
}
