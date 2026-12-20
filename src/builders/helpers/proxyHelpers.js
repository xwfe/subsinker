import { parseCountryFromNodeName } from '../../utils.js';
import { stripCommentsPreservingLines } from '../../utils/commentProcessor.js';

export const INFO_HINT_RE = /套餐|剩余|到期|已用|重置|流量|官网|续费|地址|更新订阅|过期|有效|试用|公告|维护|客服|网址|禁止|订阅托管|激活订阅|超时请/;

export function isInfoHintNodeName(name) {
    if (!name || typeof name !== 'string') return false;
    return INFO_HINT_RE.test(name.trim());
}

/**
 * Compile user-supplied node exclusion rules (newline or `|` separated).
 * Supports `exact:<nodeName>` for literal matching of names containing regex
 * metacharacters, or case-insensitive regular expressions / substring fallback.
 * Supports `#`, `//`, `;`, and `/* ... *\/` single-line & multi-line comments.
 */
export function compileNodeExcludeMatcher(excludeRaw) {
    if (!excludeRaw || typeof excludeRaw !== 'string') return null;
    const cleaned = stripCommentsPreservingLines(excludeRaw);
    const lines = cleaned
        .split(/\r?\n/)
        .map(line => line.trim())
        .filter(Boolean);
    if (lines.length === 0) return null;

    const exactSet = new Set();
    const regexList = [];
    const substringList = [];

    for (const line of lines) {
        if (line.toLowerCase().startsWith('exact:')) {
            const target = line.slice(6).trim();
            if (target) exactSet.add(target);
            continue;
        }
        if (line.length <= 240) {
            try {
                regexList.push(new RegExp(line, 'i'));
                continue;
            } catch {
                // Fall back to literal case-insensitive substring match on invalid regex syntax.
            }
        }
        substringList.push(line.toLowerCase());
    }

    if (exactSet.size === 0 && regexList.length === 0 && substringList.length === 0) {
        return null;
    }

    return (rawName) => {
        const name = String(rawName || '').trim();
        if (!name) return false;
        if (exactSet.has(name)) return true;
        for (const re of regexList) {
            if (re.test(name)) return true;
        }
        if (substringList.length > 0) {
            const lowered = name.toLowerCase();
            for (const sub of substringList) {
                if (lowered.includes(sub)) return true;
            }
        }
        return false;
    };
}

/**
 * Dynamically filter out traffic/expiry banner placeholder nodes and user-excluded
 * dead/unwanted node names.
 */
export function filterProxiesByOptions(proxies = [], { filterInfoNodes = false, exclude = '' } = {}) {
    const excludeMatcher = compileNodeExcludeMatcher(exclude);
    if (!filterInfoNodes && !excludeMatcher) {
        return { proxies: Array.isArray(proxies) ? proxies : [], filteredInfoCount: 0, excludedCount: 0 };
    }

    const kept = [];
    let filteredInfoCount = 0;
    let excludedCount = 0;

    for (const proxy of proxies || []) {
        if (!proxy) continue;
        const name = String(proxy.name ?? proxy.tag ?? '').trim();
        if (filterInfoNodes && isInfoHintNodeName(name)) {
            filteredInfoCount++;
            continue;
        }
        if (excludeMatcher && excludeMatcher(name)) {
            excludedCount++;
            continue;
        }
        kept.push(proxy);
    }

    return { proxies: kept, filteredInfoCount, excludedCount };
}

function defaultGetName(item) {
    return item?.name || item?.tag || '';
}

function defaultSetName(item, name) {
    if (item) {
        if ('name' in item) {
            item.name = name;
        } else if ('tag' in item) {
            item.tag = name;
        }
    }
}

function defaultIsSame(a, b) {
    return JSON.stringify(a) === JSON.stringify(b);
}

function normalizeProxyType(rawType) {
    const lowered = String(rawType || '').trim().toLowerCase();
    if (lowered === 'shadowsocks') return 'ss';
    if (lowered === 'socks') return 'socks5';
    if (lowered === 'hy2') return 'hysteria2';
    return lowered;
}

function normalizeServerHost(server) {
    if (typeof server !== 'string' && typeof server !== 'number') return '';
    return String(server).trim().toLowerCase().replace(/^\[|\]$/g, '');
}

function extractPort(proxy) {
    const raw = proxy?.port ?? proxy?.server_port;
    if (raw === undefined || raw === null || raw === '') return NaN;
    const num = Number(raw);
    return Number.isInteger(num) ? num : NaN;
}

function hasNonEmptyString(val) {
    return typeof val === 'string' ? val.trim().length > 0 : (typeof val === 'number');
}

function canonicalizeObject(obj) {
    if (!obj || typeof obj !== 'object') return '';
    if (Array.isArray(obj)) {
        return obj.map(item => (typeof item === 'object' ? canonicalizeObject(item) : String(item ?? '').trim())).join(',');
    }
    const keys = Object.keys(obj).sort();
    const parts = [];
    for (const k of keys) {
        const val = obj[k];
        if (val === undefined || val === null || val === '') continue;
        parts.push(`${k.toLowerCase()}=${typeof val === 'object' ? canonicalizeObject(val) : String(val).trim()}`);
    }
    return parts.join('&');
}

/**
 * Validate that a parsed proxy object has a legal host, port (1..65535), and
 * the required primary credentials for its protocol. Used to softly skip single
 * dirty/corrupted records in public or mixed subscriptions without failing healthy nodes.
 */
export function isValidProxyNode(proxy) {
    if (!proxy || typeof proxy !== 'object') return false;
    const type = normalizeProxyType(proxy.type);
    if (!type) return false;

    const server = normalizeServerHost(proxy.server);
    if (!server || /[\s\r\n\0]/.test(server)) return false;

    const port = extractPort(proxy);
    if (!Number.isInteger(port) || port < 1 || port > 65535) return false;

    switch (type) {
        case 'vless':
        case 'vmess':
        case 'tuic':
            return hasNonEmptyString(proxy.uuid);
        case 'ss':
            return hasNonEmptyString(proxy.cipher ?? proxy.method)
                && proxy.password !== undefined && proxy.password !== null && String(proxy.password) !== '';
        case 'ssr':
            return hasNonEmptyString(proxy.cipher ?? proxy.method)
                && hasNonEmptyString(proxy.protocol)
                && hasNonEmptyString(proxy.obfs)
                && proxy.password !== undefined && proxy.password !== null && String(proxy.password) !== '';
        case 'trojan':
        case 'anytls':
            return proxy.password !== undefined && proxy.password !== null && String(proxy.password) !== '';
        case 'wireguard': {
            const hasPriv = hasNonEmptyString(proxy['private-key'] ?? proxy.private_key);
            const peerKey = proxy['public-key'] ?? proxy.peer_public_key ?? proxy.peers?.[0]?.public_key;
            return hasPriv && hasNonEmptyString(peerKey);
        }
        case 'snell':
            return hasNonEmptyString(proxy.psk);
        case 'hysteria2':
        case 'hysteria':
        case 'socks5':
        case 'http':
        case 'mieru':
        case 'sudoku':
        case 'masque':
        case 'ssh':
            return true;
        default:
            return false;
    }
}

function extractTlsAndRealitySignature(proxy, normalizedServer) {
    const rawSni = String(
        proxy.tls?.server_name ?? proxy.servername ?? proxy.sni ?? ''
    ).trim().toLowerCase();
    const sni = rawSni && rawSni !== normalizedServer ? rawSni : '';

    const realityPub = String(
        proxy.tls?.reality?.public_key ?? proxy['reality-opts']?.['public-key'] ?? ''
    ).trim();
    const realitySid = String(
        proxy.tls?.reality?.short_id ?? proxy['reality-opts']?.['short-id'] ?? ''
    ).trim();
    const realitySpx = String(
        proxy.tls?.reality?.spider_x ?? proxy['reality-opts']?.['spider-x'] ?? ''
    ).trim();
    const realityPqv = String(
        proxy.tls?.reality?.mldsa65_verify ?? proxy['reality-opts']?.['mldsa65-verify'] ?? ''
    ).trim();
    const realitySig = (realityPub || realitySid || realitySpx || realityPqv)
        ? `reality:${realityPub}:${realitySid}:${realitySpx}:${realityPqv}`
        : '';

    const echCfg = String(
        proxy.tls?.ech?.config ?? proxy.tls?.ech?.query_server_name ?? proxy['ech-opts']?.config ?? proxy['ech-opts']?.['query-server-name'] ?? ''
    ).trim();
    const echSig = echCfg ? `ech:${echCfg}` : '';

    const alpnRaw = proxy.tls?.alpn ?? proxy.alpn;
    const alpn = Array.isArray(alpnRaw) ? alpnRaw.map(x => String(x).trim().toLowerCase()).filter(Boolean).join(',') : String(alpnRaw || '').trim().toLowerCase();

    return `${sni}|${realitySig}|${echSig}|${alpn}`;
}

function extractVirtualHost(proxy, normalizedServer) {
    const tlsSig = extractTlsAndRealitySignature(proxy, normalizedServer);

    const headers = proxy.transport?.headers
        ?? proxy['ws-opts']?.headers
        ?? proxy['http-opts']?.headers
        ?? proxy['xhttp-opts']?.headers;
    const rawHostHeader = headers?.Host ?? headers?.host ?? proxy.transport?.host ?? proxy['h2-opts']?.host ?? proxy['xhttp-opts']?.host ?? '';
    const hostStr = (Array.isArray(rawHostHeader) ? rawHostHeader[0] : String(rawHostHeader || '')).trim().toLowerCase();
    const rawSni = String(proxy.tls?.server_name ?? proxy.servername ?? proxy.sni ?? '').trim().toLowerCase();
    const host = hostStr && hostStr !== normalizedServer && hostStr !== rawSni ? hostStr : '';

    return `${tlsSig}|${host}`;
}

function extractTransportSignature(proxy, normalizedType, normalizedServer) {
    const vhost = extractVirtualHost(proxy, normalizedServer);
    if (['hysteria', 'hysteria2', 'tuic', 'wireguard'].includes(normalizedType)) {
        return `udp||${vhost}`;
    }
    if (normalizedType === 'ss') {
        const plugin = String(proxy.plugin ?? proxy.obfs ?? '').trim().toLowerCase();
        const uot = proxy['udp-over-tcp'] || proxy.udp_over_tcp ? 'uot' : '';
        if (plugin) {
            const opts = proxy.plugin_opts ?? proxy['plugin-opts'] ?? {};
            const legacyObfsHost = proxy['obfs-host'] ? `obfshost=${String(proxy['obfs-host']).trim().toLowerCase()}` : '';
            const optsCopy = { ...opts };
            if (optsCopy.host && String(optsCopy.host).trim().toLowerCase() === normalizedServer) {
                delete optsCopy.host;
            }
            return `ss-${plugin}|${canonicalizeObject(optsCopy)}|${legacyObfsHost}|${uot}`;
        }
        return `tcp||${vhost}|${uot}`;
    }
    let net = String(proxy.transport?.type || proxy.network || 'tcp').trim().toLowerCase();
    if (net === 'ws' && (proxy['ws-opts']?.['v2ray-http-upgrade'] || proxy.transport?.type === 'httpupgrade')) {
        net = 'httpupgrade';
    }
    let pathOrService = '';
    if (net === 'ws' || net === 'http' || net === 'h2' || net === 'xhttp' || net === 'splithttp' || net === 'httpupgrade') {
        const rawPath = proxy.transport?.path
            ?? proxy['ws-opts']?.path
            ?? proxy['http-opts']?.path
            ?? proxy['h2-opts']?.path
            ?? proxy['xhttp-opts']?.path
            ?? '';
        const normalizedPath = Array.isArray(rawPath) ? rawPath.join(',') : String(rawPath || '').trim();
        const xhttpMode = String(proxy['xhttp-opts']?.mode ?? proxy.transport?.mode ?? '').trim().toLowerCase();
        const cleanPath = normalizedPath === '/' ? '' : normalizedPath;
        pathOrService = xhttpMode ? `${cleanPath}@${xhttpMode}` : cleanPath;
    } else if (net === 'grpc') {
        pathOrService = String(
            proxy.transport?.service_name ?? proxy['grpc-opts']?.['grpc-service-name'] ?? ''
        ).trim();
    }
    return `${net}|${pathOrService}|${vhost}`;
}

/**
 * Compute a lossless format-agnostic fingerprint covering every wire-level routing
 * and authentication parameter (including Reality pbk/sid, VLESS flow/encryption,
 * SSR protocol-param/obfs-param, Hysteria2 obfs/ports, ShadowTLS/v2ray-plugin opts,
 * HTTP custom headers, WireGuard tunnel IP/reserved/PSK, Snell version/obfs, and dialer chain).
 */
const FINGERPRINT_MEMO = new WeakMap();

export function buildProxyFingerprint(proxy) {
    if (!proxy || typeof proxy !== 'object') return null;
    if (FINGERPRINT_MEMO.has(proxy)) {
        return FINGERPRINT_MEMO.get(proxy);
    }
    const type = normalizeProxyType(proxy.type);
    const server = normalizeServerHost(proxy.server);
    const port = extractPort(proxy);
    if (!type || !server || !Number.isInteger(port) || port < 1 || port > 65535) {
        return null;
    }

    let credential = '';
    switch (type) {
        case 'ss':
            credential = `${String(proxy.cipher ?? proxy.method ?? '').trim().toLowerCase()}:${String(proxy.password ?? '')}`;
            break;
        case 'ssr':
            credential = [
                String(proxy.cipher ?? proxy.method ?? '').trim().toLowerCase(),
                String(proxy.protocol ?? '').trim().toLowerCase(),
                String(proxy['protocol-param'] ?? proxy.protocol_param ?? '').trim(),
                String(proxy.obfs ?? '').trim().toLowerCase(),
                String(proxy['obfs-param'] ?? proxy.obfs_param ?? '').trim(),
                String(proxy.password ?? '')
            ].join(':');
            break;
        case 'vless': {
            const uuid = String(proxy.uuid ?? '').trim().toLowerCase();
            const flow = String(proxy.flow ?? '').trim().toLowerCase();
            const enc = String(proxy.encryption ?? '').trim().toLowerCase();
            const cleanEnc = enc === 'none' ? '' : enc;
            const tlsFlag = Boolean(proxy.tls?.enabled || proxy.tls === true || proxy.tls?.reality?.enabled || proxy['reality-opts']) ? 'tls' : 'plain';
            credential = `${uuid}:${flow}:${cleanEnc}:${tlsFlag}`;
            break;
        }
        case 'vmess': {
            const uuid = String(proxy.uuid ?? '').trim().toLowerCase();
            const aid = Number(proxy.alterId ?? proxy.alter_id ?? 0) || 0;
            const rawSec = String(proxy.cipher ?? proxy.security ?? 'auto').trim().toLowerCase();
            const sec = !rawSec || rawSec === 'auto' ? 'auto' : rawSec;
            const tlsFlag = Boolean(proxy.tls?.enabled || proxy.tls === true) ? 'tls' : 'plain';
            credential = `${uuid}:${aid}:${sec}:${tlsFlag}`;
            break;
        }
        case 'tuic': {
            const relayMode = String(proxy['udp-relay-mode'] ?? proxy.udp_relay_mode ?? 'native').trim().toLowerCase();
            const ipOverride = String(proxy.ip ?? '').trim().toLowerCase();
            credential = `${String(proxy.uuid ?? '').trim().toLowerCase()}:${String(proxy.password ?? '')}:${relayMode}:${ipOverride}`;
            break;
        }
        case 'trojan':
        case 'anytls': {
            const flow = String(proxy.flow ?? '').trim().toLowerCase();
            credential = `${String(proxy.password ?? '')}:${flow}`;
            break;
        }
        case 'hysteria2': {
            const hopPorts = proxy.ports ?? proxy.mport
                ?? (Array.isArray(proxy.server_ports) ? proxy.server_ports.join(',').replace(/:/g, '-') : '');
            const obfsType = String(proxy.obfs?.type ?? (typeof proxy.obfs === 'string' ? proxy.obfs : '') ?? '').trim().toLowerCase();
            const obfsPass = String(proxy.obfs?.password ?? proxy['obfs-password'] ?? '').trim();
            credential = `${String(proxy.password ?? proxy.auth ?? '')}:${String(hopPorts || '').trim()}:${obfsType}:${obfsPass}`;
            break;
        }
        case 'hysteria': {
            const proto = String(proxy.protocol ?? 'udp').trim().toLowerCase();
            const obfs = String(proxy.obfs ?? '').trim();
            credential = `${String(proxy['auth-str'] ?? proxy.auth_str ?? proxy.auth ?? '')}:${proto}:${obfs}`;
            break;
        }
        case 'socks5':
        case 'http': {
            const tlsFlag = Boolean(proxy.tls?.enabled || proxy.tls === true) ? 'tls' : 'plain';
            const hdrSig = proxy.headers ? canonicalizeObject(proxy.headers) : '';
            credential = `${String(proxy.username ?? '')}:${String(proxy.password ?? '')}:${tlsFlag}:${hdrSig}`;
            break;
        }
        case 'wireguard': {
            const priv = String(proxy['private-key'] ?? proxy.private_key ?? '').trim();
            const pub = String(proxy['public-key'] ?? proxy.peer_public_key ?? proxy.peers?.[0]?.public_key ?? '').trim();
            const psk = String(proxy['pre-shared-key'] ?? proxy.pre_shared_key ?? '').trim();
            const v4 = proxy.ip || (Array.isArray(proxy.local_address)
                ? proxy.local_address.find(a => !String(a).includes(':'))?.split('/')[0]
                : '');
            const v6 = proxy.ipv6 || (Array.isArray(proxy.local_address)
                ? proxy.local_address.find(a => String(a).includes(':'))?.split('/')[0]
                : '');
            const reserved = Array.isArray(proxy.reserved) ? proxy.reserved.join(',') : String(proxy.reserved ?? '').trim();
            credential = `${priv}:${pub}:${psk}:${String(v4 || '').trim()}:${String(v6 || '').trim()}:${reserved}`;
            break;
        }
        case 'snell': {
            const ver = String(proxy.version ?? '').trim();
            const obfsOpts = canonicalizeObject(proxy['obfs-opts'] ?? proxy.obfs_opts);
            credential = `${String(proxy.psk ?? '')}:${ver}:${obfsOpts}`;
            break;
        }
        default:
            credential = JSON.stringify([proxy.uuid, proxy.password, proxy.username, proxy.psk]);
            break;
    }

    const transportSig = extractTransportSignature(proxy, type, server);
    const dialer = String(proxy['dialer-proxy'] ?? proxy.detour ?? '').trim();
    const fp = `${type}|${server}|${port}|${credential}|${transportSig}|${dialer}`;
    FINGERPRINT_MEMO.set(proxy, fp);
    return fp;
}

export function extractNodeRegionCode(proxy) {
    const name = String(proxy?.name ?? proxy?.tag ?? '').trim();
    if (!name || isInfoHintNodeName(name)) return '';
    return parseCountryFromNodeName(name)?.code || '';
}

export function isSameProxyEndpoint(a = {}, b = {}) {
    const fpA = buildProxyFingerprint(a);
    const fpB = buildProxyFingerprint(b);
    if (fpA && fpB) {
        if (fpA !== fpB) return false;
        const regA = extractNodeRegionCode(a);
        const regB = extractNodeRegionCode(b);
        if (regA && regB && regA !== regB) return false;
        return true;
    }
    const { name: _nA, tag: _tA, ...restA } = a || {};
    const { name: _nB, tag: _tB, ...restB } = b || {};
    return JSON.stringify(restA) === JSON.stringify(restB);
}

/**
 * Losslessly deduplicate identical endpoints while ensuring:
 * 1) Cloned traffic/expiry banner nodes (`剩余流量`, `套餐到期`) never swallow real proxy nodes;
 * 2) Multi-region Anycast entries explicitly labeled with different country codes (`JP` vs `US`)
 *    are both retained so downstream region policy groups never lose a country.
 */
export function deduplicateProxies(proxies = [], { enabled = true } = {}) {
    if (!enabled) {
        return { proxies: (proxies || []).filter(Boolean), dedupedCount: 0 };
    }

    const seenByFp = new Map();
    const unique = [];
    let dedupedCount = 0;

    for (const proxy of proxies || []) {
        if (!proxy) continue;
        const fp = buildProxyFingerprint(proxy);
        if (!fp) {
            unique.push(proxy);
            continue;
        }

        const name = String(proxy.name ?? proxy.tag ?? '').trim();
        const isInfo = isInfoHintNodeName(name);
        const regionCode = isInfo ? '' : (parseCountryFromNodeName(name)?.code || '');

        const bucket = seenByFp.get(fp);
        if (!bucket) {
            const idx = unique.length;
            unique.push(proxy);
            seenByFp.set(fp, [{ idx, isInfo, regionCode }]);
            continue;
        }

        // If an earlier banner/info node cloned this endpoint, replace it in-place with the real node!
        const infoSlot = !isInfo ? bucket.find(entry => entry.isInfo) : null;
        if (infoSlot) {
            unique[infoSlot.idx] = proxy;
            infoSlot.isInfo = false;
            infoSlot.regionCode = regionCode;
            dedupedCount += 1;
            continue;
        }

        // If incoming is an info banner cloning an already-kept node, drop the banner.
        if (isInfo) {
            dedupedCount += 1;
            continue;
        }

        // Check whether a matching real node already covers this region (or has unspecified region).
        const conflictWithSameOrUnlabeledRegion = bucket.some(entry =>
            !entry.isInfo && (!entry.regionCode || !regionCode || entry.regionCode === regionCode)
        );
        if (conflictWithSameOrUnlabeledRegion) {
            dedupedCount += 1;
            continue;
        }

        // Different explicit country labels on an Anycast endpoint (e.g. JP vs US): keep both!
        const idx = unique.length;
        unique.push(proxy);
        bucket.push({ idx, isInfo: false, regionCode });
    }

    return { proxies: unique, dedupedCount };
}

export function addProxyWithDedup(collection, proxy, { getName = defaultGetName, setName = defaultSetName, isSame = defaultIsSame, dedupe = true } = {}) {
    if (!proxy) return;
    if (!Array.isArray(collection)) {
        throw new Error('addProxyWithDedup expects the target collection to be an array');
    }

    let candidate = proxy;
    const targetName = getName(candidate) || '';
    if (dedupe) {
        const incomingIsInfo = isInfoHintNodeName(targetName);
        const existingIdx = collection.findIndex(item => isSame(item, candidate));
        if (existingIdx >= 0) {
            const existingName = getName(collection[existingIdx]) || '';
            if (!incomingIsInfo && isInfoHintNodeName(existingName)) {
                collection[existingIdx] = candidate;
            }
            return;
        }
    }

    const usedNames = new Set(collection.map(item => getName(item) || ''));
    if (usedNames.has(targetName) && typeof setName === 'function' && targetName) {
        let suffix = 2;
        while (usedNames.has(`${targetName} ${suffix}`)) suffix += 1;
        const updated = setName(candidate, `${targetName} ${suffix}`);
        if (typeof updated !== 'undefined') {
            candidate = updated;
        }
    }

    collection.push(candidate);
}
