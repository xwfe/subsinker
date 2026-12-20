import { coerceYamlBool, deepCopy } from '../utils.js';
import { parseClashEchOpts, parseClashXhttpOpts } from './protocols/vlessXhttp.js';

const CLASH_PROXY_BOOLEAN_KEYS = [
    'udp',
    'tls',
    'skip-cert-verify',
    'tfo',
    'fast-open',
    'mptcp',
    'reuse',
    'disable-sni',
    'remote-dns-resolve',
    'zero-rtt',
    'reduce-rtt',
    'udp-over-tcp',
    'v2ray-http-upgrade',
    'v2ray-http-upgrade-fast-open'
];

/**
 * Normalize quoted `"true"` / `"false"` strings on known boolean Clash proxy fields
 * without touching string credentials (`name`, `password`, `uuid`, `psk`, `short-id`).
 */
export function sanitizeClashProxyBooleans(rawProxy) {
    if (!rawProxy || typeof rawProxy !== 'object') return rawProxy;
    const out = { ...rawProxy };
    for (const key of CLASH_PROXY_BOOLEAN_KEYS) {
        if (out[key] !== undefined) {
            const coerced = coerceYamlBool(out[key]);
            if (coerced !== undefined) out[key] = coerced;
        }
    }
    if (out['ws-opts'] && typeof out['ws-opts'] === 'object') {
        const ws = { ...out['ws-opts'] };
        for (const k of ['v2ray-http-upgrade', 'v2ray-http-upgrade-fast-open']) {
            if (ws[k] !== undefined) {
                const c = coerceYamlBool(ws[k]);
                if (c !== undefined) ws[k] = c;
            }
        }
        out['ws-opts'] = ws;
    }
    if (out['ech-opts'] && typeof out['ech-opts'] === 'object') {
        const ech = { ...out['ech-opts'] };
        if (ech.enable !== undefined) {
            const c = coerceYamlBool(ech.enable);
            if (c !== undefined) ech.enable = c;
        }
        out['ech-opts'] = ech;
    }
    if (out['xhttp-opts'] && typeof out['xhttp-opts'] === 'object') {
        const xh = { ...out['xhttp-opts'] };
        if (xh['no-grpc-header'] !== undefined) {
            const c = coerceYamlBool(xh['no-grpc-header']);
            if (c !== undefined) xh['no-grpc-header'] = c;
        }
        if (xh['download-settings'] && typeof xh['download-settings'] === 'object') {
            const dl = { ...xh['download-settings'] };
            for (const k of ['tls', 'skip-cert-verify', 'no-grpc-header']) {
                if (dl[k] !== undefined) {
                    const c = coerceYamlBool(dl[k]);
                    if (c !== undefined) dl[k] = c;
                }
            }
            xh['download-settings'] = dl;
        }
        out['xhttp-opts'] = xh;
    }
    return out;
}

function parseCommonYamlTransport(p) {
    const rawNet = typeof (p.network || p['network-type']) === 'string'
        ? String(p.network || p['network-type']).trim().toLowerCase()
        : '';
    if (rawNet === 'ws') {
        const w = p['ws-opts'] || {};
        if (coerceYamlBool(w['v2ray-http-upgrade'], false)) {
            return {
                type: 'httpupgrade',
                path: w.path,
                ...(w.headers?.Host || w.headers?.host ? { host: w.headers.Host || w.headers.host } : {}),
                ...(w.headers ? { headers: w.headers } : {})
            };
        }
        return { type: 'ws', path: w.path, headers: w.headers };
    }
    if (rawNet === 'httpupgrade') {
        const w = p['ws-opts'] || {};
        return {
            type: 'httpupgrade',
            path: w.path ?? p.path,
            ...(w.headers?.Host || w.headers?.host ? { host: w.headers.Host || w.headers.host } : {})
        };
    }
    if (rawNet === 'grpc') {
        const g = p['grpc-opts'] || {};
        return { type: 'grpc', service_name: g['grpc-service-name'] };
    }
    if (rawNet === 'http') {
        const h = p['http-opts'] || {};
        return { type: 'http', method: h.method || 'GET', path: h.path, headers: h.headers };
    }
    if (rawNet === 'h2') {
        const h2 = p['h2-opts'] || {};
        return { type: 'h2', path: h2.path, host: h2.host };
    }
    if (rawNet === 'xhttp' || rawNet === 'splithttp' || p['xhttp-opts']) {
        return parseClashXhttpOpts(p['xhttp-opts'] || {});
    }
    return undefined;
}

function buildYamlRealityBlock(reality) {
    if (!reality || typeof reality !== 'object') return undefined;
    return {
        enabled: true,
        public_key: reality['public-key'],
        ...(reality['short-id'] !== undefined ? { short_id: String(reality['short-id']) } : {}),
        ...(reality['spider-x'] ? { spider_x: String(reality['spider-x']) } : {}),
        ...(reality['mldsa65-verify'] ? { mldsa65_verify: String(reality['mldsa65-verify']) } : {})
    };
}

export function convertYamlProxyToObject(rawProxy) {
    if (!rawProxy || typeof rawProxy !== 'object' || !rawProxy.type) return null;
    const p = sanitizeClashProxyBooleans(rawProxy);
    const type = String(p.type).trim().toLowerCase();
    const name = p.name || p.tag || 'proxy';
    const toArray = (value) => {
        if (value === undefined || value === null) return undefined;
        return Array.isArray(value) ? value : [value];
    };
    const fastOpenVal = coerceYamlBool(p['fast-open'] ?? p.tfo);
    const udpVal = coerceYamlBool(p.udp);
    const skipCertVerify = coerceYamlBool(p['skip-cert-verify'], false);

    switch (type) {
        case 'ss':
        case 'shadowsocks':
            return {
                tag: name,
                type: 'shadowsocks',
                server: p.server,
                server_port: parseInt(p.port),
                method: p.cipher || p.method,
                password: p.password,
                network: 'tcp',
                tcp_fast_open: Boolean(fastOpenVal),
                udp: udpVal,
                plugin: p.plugin,
                plugin_opts: p['plugin-opts'],
                ...(p['dialer-proxy'] ? { 'dialer-proxy': p['dialer-proxy'] } : {})
            };
        case 'vmess': {
            const tlsEnabled = coerceYamlBool(p.tls, false);
            const tls = tlsEnabled
                ? {
                    enabled: true,
                    server_name: p.servername || p.sni,
                    insecure: skipCertVerify
                }
                : { enabled: false };
            if (p['client-fingerprint'] && tls.enabled) {
                tls.utls = { enabled: true, fingerprint: p['client-fingerprint'] };
            }
            const transport = parseCommonYamlTransport(p);
            return {
                tag: name,
                type: 'vmess',
                server: p.server,
                server_port: parseInt(p.port),
                uuid: p.uuid,
                alter_id: typeof p.alterId !== 'undefined' ? parseInt(p.alterId) : 0,
                security: p.cipher || p.security || 'auto',
                network: transport?.type || p.network || 'tcp',
                tcp_fast_open: Boolean(fastOpenVal),
                transport,
                tls,
                udp: udpVal,
                packet_encoding: p['packet-encoding'],
                alpn: toArray(p.alpn),
                ...(p['dialer-proxy'] ? { 'dialer-proxy': p['dialer-proxy'] } : {})
            };
        }
        case 'vless': {
            const realityBlock = buildYamlRealityBlock(p['reality-opts']);
            const echBlock = parseClashEchOpts(p['ech-opts'], coerceYamlBool);
            const tlsEnabled = coerceYamlBool(p.tls, Boolean(realityBlock || echBlock));
            const tls = tlsEnabled
                ? {
                    enabled: true,
                    server_name: p.servername || p.sni,
                    insecure: skipCertVerify,
                    ...(realityBlock ? { reality: realityBlock } : {}),
                    ...(echBlock ? { ech: echBlock } : {})
                }
                : { enabled: false };
            if (p['client-fingerprint']) {
                tls.utls = {
                    enabled: true,
                    fingerprint: p['client-fingerprint']
                };
            }
            const transport = parseCommonYamlTransport(p);
            const encryption = p.encryption && p.encryption !== 'none' ? p.encryption : undefined;
            return {
                tag: name,
                type: 'vless',
                server: p.server,
                server_port: parseInt(p.port),
                uuid: p.uuid,
                tcp_fast_open: Boolean(fastOpenVal),
                tls,
                transport,
                network: transport?.type || 'tcp',
                flow: p.flow ?? undefined,
                ...(encryption ? { encryption } : {}),
                udp: udpVal,
                packet_encoding: p['packet-encoding'],
                alpn: toArray(p.alpn),
                ...(p['dialer-proxy'] ? { 'dialer-proxy': p['dialer-proxy'] } : {})
            };
        }
        case 'trojan': {
            const realityBlock = buildYamlRealityBlock(p['reality-opts']);
            const echBlock = parseClashEchOpts(p['ech-opts'], coerceYamlBool);
            const tlsEnabled = coerceYamlBool(p.tls, true);
            const tls = tlsEnabled
                ? {
                    enabled: true,
                    server_name: p.servername || p.sni,
                    insecure: skipCertVerify,
                    ...(realityBlock ? { reality: realityBlock } : {}),
                    ...(echBlock ? { ech: echBlock } : {})
                }
                : { enabled: false };
            if (p['client-fingerprint']) {
                tls.utls = {
                    enabled: true,
                    fingerprint: p['client-fingerprint']
                };
            }
            const transport = parseCommonYamlTransport(p);
            return {
                type: 'trojan',
                tag: name,
                server: p.server,
                server_port: parseInt(p.port),
                password: p.password,
                network: transport?.type || p.network || 'tcp',
                tcp_fast_open: Boolean(fastOpenVal),
                tls,
                transport,
                flow: p.flow ?? undefined,
                ...(udpVal !== undefined ? { udp: udpVal } : {}),
                alpn: toArray(p.alpn),
                ...(p['dialer-proxy'] ? { 'dialer-proxy': p['dialer-proxy'] } : {})
            };
        }
        case 'hysteria': {
            const isV1 = Boolean(p['auth-str'] || p.auth_str || p.protocol || p['recv-window']);
            if (isV1) {
                return {
                    tag: name,
                    type: 'hysteria',
                    server: p.server,
                    server_port: parseInt(p.port),
                    auth_str: p['auth-str'] || p.auth_str || p.auth,
                    up_mbps: p.up ?? p.up_mbps ?? 50,
                    down_mbps: p.down ?? p.down_mbps ?? 200,
                    obfs: p.obfs,
                    protocol: p.protocol,
                    tls: {
                        enabled: true,
                        server_name: p.sni,
                        alpn: toArray(p.alpn),
                        insecure: skipCertVerify
                    },
                    recv_window_conn: p['recv-window-conn'],
                    recv_window: p['recv-window'],
                    fast_open: fastOpenVal,
                    ...(p['dialer-proxy'] ? { 'dialer-proxy': p['dialer-proxy'] } : {})
                };
            }
            // Fall through when hysteria is used as an alias for hysteria2.
        }
        case 'hysteria2':
        case 'hy2': {
            const tls = {
                enabled: true,
                server_name: p.sni,
                insecure: skipCertVerify
            };
            const obfs = {};
            if (p.obfs) {
                obfs.type = p.obfs;
                obfs.password = p['obfs-password'];
            }
            const hopIntervalRaw = p['hop-interval'];
            const hopInterval = Number(hopIntervalRaw);
            return {
                tag: name,
                type: 'hysteria2',
                server: p.server,
                server_port: parseInt(p.port),
                password: p.password,
                tls,
                obfs: Object.keys(obfs).length > 0 ? obfs : undefined,
                auth: p.auth,
                recv_window_conn: p['recv-window-conn'],
                up: p.up,
                down: p.down,
                ports: p.mport || p.ports,
                hop_interval: Number.isNaN(hopInterval) ? hopIntervalRaw : hopInterval,
                alpn: toArray(p.alpn),
                fast_open: fastOpenVal,
                ...(p['dialer-proxy'] ? { 'dialer-proxy': p['dialer-proxy'] } : {})
            };
        }
        case 'tuic': {
            return {
                tag: name,
                type: 'tuic',
                server: p.server,
                server_port: parseInt(p.port),
                uuid: p.uuid,
                password: p.password,
                congestion_control: p['congestion-controller'] || p.congestion_control,
                tls: {
                    enabled: true,
                    server_name: p.sni,
                    alpn: toArray(p.alpn),
                    insecure: skipCertVerify
                },
                flow: p.flow ?? undefined,
                udp_relay_mode: p['udp-relay-mode'],
                zero_rtt: coerceYamlBool(p['zero-rtt']),
                reduce_rtt: coerceYamlBool(p['reduce-rtt']),
                fast_open: fastOpenVal,
                disable_sni: coerceYamlBool(p['disable-sni']),
                ...(p['dialer-proxy'] ? { 'dialer-proxy': p['dialer-proxy'] } : {})
            };
        }
        case 'anytls': {
            const tls = {
                enabled: true,
                server_name: p.sni,
                insecure: skipCertVerify,
                alpn: toArray(p.alpn)
            };
            if (p['client-fingerprint']) {
                tls.utls = {
                    enabled: true,
                    fingerprint: p['client-fingerprint']
                };
            }
            return {
                tag: name,
                type: 'anytls',
                server: p.server,
                server_port: parseInt(p.port),
                password: p.password,
                udp: udpVal !== undefined ? udpVal : true,
                'idle-session-check-interval': p['idle-session-check-interval'],
                'idle-session-timeout': p['idle-session-timeout'],
                'min-idle-session': p['min-idle-session'],
                tls,
                ...(p['dialer-proxy'] ? { 'dialer-proxy': p['dialer-proxy'] } : {})
            };
        }
        case 'ssr': {
            return {
                tag: name,
                type: 'ssr',
                server: p.server,
                server_port: parseInt(p.port),
                method: p.cipher || p.method,
                password: p.password,
                protocol: p.protocol,
                protocol_param: p['protocol-param'] ?? p.protocol_param,
                obfs: p.obfs,
                obfs_param: p['obfs-param'] ?? p.obfs_param,
                udp: udpVal !== undefined ? udpVal : true,
                ...(p['dialer-proxy'] ? { 'dialer-proxy': p['dialer-proxy'] } : {})
            };
        }
        case 'socks':
        case 'socks5': {
            const tlsEnabled = coerceYamlBool(p.tls, false);
            return {
                tag: name,
                type: 'socks',
                version: '5',
                server: p.server,
                server_port: parseInt(p.port),
                ...(p.username !== undefined ? { username: p.username } : {}),
                ...(p.password !== undefined ? { password: p.password } : {}),
                ...(tlsEnabled ? {
                    tls: {
                        enabled: true,
                        server_name: p.sni || p.servername,
                        insecure: skipCertVerify
                    }
                } : {}),
                udp: udpVal !== undefined ? udpVal : true,
                ...(p['dialer-proxy'] ? { 'dialer-proxy': p['dialer-proxy'] } : {})
            };
        }
        case 'http': {
            const tlsEnabled = coerceYamlBool(p.tls, false);
            return {
                tag: name,
                type: 'http',
                server: p.server,
                server_port: parseInt(p.port),
                ...(p.username !== undefined ? { username: p.username } : {}),
                ...(p.password !== undefined ? { password: p.password } : {}),
                ...(p.headers ? { headers: p.headers } : {}),
                ...(tlsEnabled ? {
                    tls: {
                        enabled: true,
                        server_name: p.sni || p.servername,
                        insecure: skipCertVerify
                    }
                } : {}),
                ...(p['dialer-proxy'] ? { 'dialer-proxy': p['dialer-proxy'] } : {})
            };
        }
        case 'wireguard': {
            const localAddress = [];
            if (p.ip) localAddress.push(String(p.ip).includes('/') ? p.ip : `${p.ip}/32`);
            if (p.ipv6) localAddress.push(String(p.ipv6).includes('/') ? p.ipv6 : `${p.ipv6}/128`);
            const remoteDns = coerceYamlBool(p['remote-dns-resolve']);
            return {
                tag: name,
                type: 'wireguard',
                server: p.server,
                server_port: parseInt(p.port),
                private_key: p['private-key'] || p.private_key,
                peer_public_key: p['public-key'] || p.peer_public_key,
                ...(p['pre-shared-key'] || p.pre_shared_key ? { pre_shared_key: p['pre-shared-key'] || p.pre_shared_key } : {}),
                local_address: localAddress.length > 0 ? localAddress : (p.local_address || ['10.0.0.2/32']),
                ...(p.ip ? { ip: p.ip } : {}),
                ...(p.ipv6 ? { ipv6: p.ipv6 } : {}),
                ...(p.mtu !== undefined ? { mtu: p.mtu } : {}),
                ...(p.reserved !== undefined ? { reserved: p.reserved } : {}),
                ...(remoteDns !== undefined ? { remote_dns_resolve: remoteDns } : {}),
                ...(p.dns ? { dns: toArray(p.dns) } : {}),
                udp: udpVal !== undefined ? udpVal : true,
                ...(p['dialer-proxy'] ? { 'dialer-proxy': p['dialer-proxy'] } : {})
            };
        }
        case 'snell': {
            const mptcpVal = coerceYamlBool(p.mptcp);
            const reuseVal = coerceYamlBool(p.reuse);
            return {
                tag: name,
                type: 'snell',
                server: p.server,
                server_port: parseInt(p.port),
                psk: p.psk,
                ...(p.version !== undefined ? { version: p.version } : {}),
                ...(p['obfs-opts'] ? { obfs_opts: p['obfs-opts'] } : {}),
                ...(fastOpenVal !== undefined ? { tfo: fastOpenVal } : {}),
                ...(mptcpVal !== undefined ? { mptcp: mptcpVal } : {}),
                ...(reuseVal !== undefined ? { reuse: reuseVal } : {}),
                udp: udpVal,
                ...(p['dialer-proxy'] ? { 'dialer-proxy': p['dialer-proxy'] } : {})
            };
        }
        case 'mieru':
        case 'sudoku':
        case 'masque': {
            const portNum = parseInt(p.port ?? p.server_port);
            const rawCopy = deepCopy(p);
            rawCopy.type = type;
            if (!Number.isNaN(portNum)) rawCopy.port = portNum;
            return {
                tag: name,
                type,
                server: p.server,
                server_port: portNum,
                ...(udpVal !== undefined ? { udp: udpVal } : {}),
                ...(p['dialer-proxy'] ? { 'dialer-proxy': p['dialer-proxy'] } : {}),
                raw_clash: rawCopy
            };
        }
        default:
            return null;
    }
}
