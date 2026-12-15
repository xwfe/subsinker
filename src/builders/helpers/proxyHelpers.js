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
        case 'ssh':
            return true;
        default:
            return false;
    }
}

function extractVirtualHost(proxy, normalizedServer) {
    const rawSni = String(
        proxy.tls?.server_name ?? proxy.servername ?? proxy.sni ?? ''
    ).trim().toLowerCase();
    const sni = rawSni && rawSni !== normalizedServer ? rawSni : '';

    const headers = proxy.transport?.headers
        ?? proxy['ws-opts']?.headers
        ?? proxy['http-opts']?.headers;
    const rawHostHeader = headers?.Host ?? headers?.host ?? proxy.transport?.host ?? proxy['h2-opts']?.host ?? '';
    const hostStr = (Array.isArray(rawHostHeader) ? rawHostHeader[0] : String(rawHostHeader || '')).trim().toLowerCase();
    const host = hostStr && hostStr !== normalizedServer && hostStr !== sni ? hostStr : '';

    return `${sni}|${host}`;
}

function extractTransportSignature(proxy, normalizedType, normalizedServer) {
    const vhost = extractVirtualHost(proxy, normalizedServer);
    if (['hysteria', 'hysteria2', 'tuic', 'wireguard'].includes(normalizedType)) {
        return `udp||${vhost}`;
    }
    if (normalizedType === 'ss') {
        const plugin = String(proxy.plugin || '').trim().toLowerCase();
        if (plugin) {
            const opts = proxy.plugin_opts ?? proxy['plugin-opts'] ?? {};
            const mode = String(opts.mode || '').trim().toLowerCase();
            const host = String(opts.host || '').trim().toLowerCase();
            const pHost = host && host !== normalizedServer ? host : '';
            const path = String(opts.path || '').trim();
            return `ss-${plugin}|${mode}:${path}|${pHost}`;
        }
    }
    const net = String(proxy.transport?.type || proxy.network || 'tcp').trim().toLowerCase();
    let pathOrService = '';
    if (net === 'ws' || net === 'http' || net === 'h2' || net === 'xhttp') {
        const rawPath = proxy.transport?.path
            ?? proxy['ws-opts']?.path
            ?? proxy['http-opts']?.path
            ?? proxy['h2-opts']?.path
            ?? proxy['xhttp-opts']?.path
            ?? '';
        const normalizedPath = Array.isArray(rawPath) ? rawPath.join(',') : String(rawPath || '').trim();
        pathOrService = normalizedPath === '/' ? '' : normalizedPath;
    } else if (net === 'grpc') {
        pathOrService = String(
            proxy.transport?.service_name ?? proxy['grpc-opts']?.['grpc-service-name'] ?? ''
        ).trim();
    }
    return `${net}|${pathOrService}|${vhost}`;
}

/**
 * Compute a format-agnostic fingerprint from (protocol, server, port, credentials,
 * transport path/vhost, dialer chain) so duplicate nodes scraped across multiple sources
 * collapse cleanly regardless of display name or source format (URI/YAML/JSON/Surge).
 */
export function buildProxyFingerprint(proxy) {
    if (!proxy || typeof proxy !== 'object') return null;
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
                String(proxy.obfs ?? '').trim().toLowerCase(),
                String(proxy.password ?? '')
            ].join(':');
            break;
        case 'vless':
        case 'vmess':
            credential = String(proxy.uuid ?? '').trim().toLowerCase();
            break;
        case 'tuic':
            credential = `${String(proxy.uuid ?? '').trim().toLowerCase()}:${String(proxy.password ?? '')}`;
            break;
        case 'trojan':
        case 'anytls':
            credential = String(proxy.password ?? '');
            break;
        case 'hysteria2': {
            const hopPorts = proxy.ports
                ?? (Array.isArray(proxy.server_ports) ? proxy.server_ports.join(',').replace(/:/g, '-') : '');
            credential = `${String(proxy.password ?? proxy.auth ?? '')}:${String(hopPorts || '').trim()}`;
            break;
        }
        case 'hysteria':
            credential = String(proxy['auth-str'] ?? proxy.auth_str ?? proxy.auth ?? '');
            break;
        case 'socks5':
        case 'http': {
            const tlsFlag = Boolean(proxy.tls?.enabled || proxy.tls === true) ? 'tls' : 'plain';
            credential = `${String(proxy.username ?? '')}:${String(proxy.password ?? '')}:${tlsFlag}`;
            break;
        }
        case 'wireguard': {
            const priv = proxy['private-key'] ?? proxy.private_key ?? '';
            const pub = proxy['public-key'] ?? proxy.peer_public_key ?? proxy.peers?.[0]?.public_key ?? '';
            credential = `${String(priv).trim()}:${String(pub).trim()}`;
            break;
        }
        case 'snell':
            credential = String(proxy.psk ?? '');
            break;
        default:
            credential = JSON.stringify([proxy.uuid, proxy.password, proxy.username, proxy.psk]);
            break;
    }

    const transportSig = extractTransportSignature(proxy, type, server);
    const dialer = String(proxy['dialer-proxy'] ?? proxy.detour ?? '').trim();
    return `${type}|${server}|${port}|${credential}|${transportSig}|${dialer}`;
}

export function isSameProxyEndpoint(a = {}, b = {}) {
    const fpA = buildProxyFingerprint(a);
    const fpB = buildProxyFingerprint(b);
    if (fpA && fpB) {
        return fpA === fpB;
    }
    const { name: _nA, tag: _tA, ...restA } = a || {};
    const { name: _nB, tag: _tB, ...restB } = b || {};
    return JSON.stringify(restA) === JSON.stringify(restB);
}

/**
 * Filter out duplicate proxy objects in order of appearance using endpoint + credential
 * fingerprinting, preserving the first occurrence and its original name.
 */
export function deduplicateProxies(proxies = []) {
    const seen = new Set();
    const unique = [];
    let dedupedCount = 0;

    for (const proxy of proxies) {
        if (!proxy) continue;
        const fp = buildProxyFingerprint(proxy);
        if (fp) {
            if (seen.has(fp)) {
                dedupedCount += 1;
                continue;
            }
            seen.add(fp);
        }
        unique.push(proxy);
    }

    return { proxies: unique, dedupedCount };
}

export function addProxyWithDedup(collection, proxy, { getName = defaultGetName, setName = defaultSetName, isSame = defaultIsSame } = {}) {
    if (!proxy) return;
    if (!Array.isArray(collection)) {
        throw new Error('addProxyWithDedup expects the target collection to be an array');
    }

    let candidate = proxy;
    const targetName = getName(candidate) || '';
    const hasIdentical = collection.some(item => isSame(item, candidate));
    if (hasIdentical) {
        return;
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
