import { encodeBase64 } from '../utils.js';

function toUrlSafeBase64(input) {
    return encodeBase64(input).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function formatHost(server) {
    if (!server) return '';
    return String(server).includes(':') && !String(server).startsWith('[')
        ? `[${server}]`
        : String(server);
}

/**
 * Serialize an internal proxy object back to a shareable URI so Base64
 * subscriptions (/xray) can include nodes extracted from Clash YAML, Sing-Box JSON,
 * Surge INI, and mixed manual inputs.
 */
export function proxyToUri(proxy) {
    if (!proxy || typeof proxy !== 'object' || !proxy.server || !proxy.server_port) {
        return null;
    }

    const host = formatHost(proxy.server);
    const port = proxy.server_port;
    const tag = encodeURIComponent(proxy.tag || proxy.name || `${proxy.type}-${host}:${port}`);

    switch (proxy.type) {
        case 'shadowsocks': {
            if (!proxy.method || proxy.password === undefined) return null;
            const userinfo = encodeBase64(`${proxy.method}:${proxy.password}`);
            return `ss://${userinfo}@${host}:${port}#${tag}`;
        }
        case 'ssr': {
            if (!proxy.method || !proxy.protocol || !proxy.obfs || proxy.password === undefined) return null;
            const passB64 = toUrlSafeBase64(String(proxy.password));
            const params = new URLSearchParams();
            if (proxy.obfs_param) params.set('obfsparam', toUrlSafeBase64(String(proxy.obfs_param)));
            if (proxy.protocol_param) params.set('protoparam', toUrlSafeBase64(String(proxy.protocol_param)));
            params.set('remarks', toUrlSafeBase64(String(proxy.tag || proxy.name || 'SSR')));
            const raw = `${host}:${port}:${proxy.protocol}:${proxy.method}:${proxy.obfs}:${passB64}/?${params.toString()}`;
            return `ssr://${toUrlSafeBase64(raw)}`;
        }
        case 'vmess': {
            if (!proxy.uuid) return null;
            const net = proxy.transport?.type || proxy.network || 'tcp';
            const payload = {
                v: '2',
                ps: proxy.tag || proxy.name || 'VMess',
                add: proxy.server,
                port: String(port),
                id: proxy.uuid,
                aid: String(proxy.alter_id ?? 0),
                scy: proxy.security || 'auto',
                net,
                type: 'none',
                host: proxy.transport?.headers?.host || proxy.transport?.headers?.Host || '',
                path: Array.isArray(proxy.transport?.path) ? proxy.transport.path[0] : (proxy.transport?.path || proxy.transport?.service_name || ''),
                tls: proxy.tls?.enabled ? 'tls' : '',
                sni: proxy.tls?.server_name || ''
            };
            return `vmess://${encodeBase64(JSON.stringify(payload))}`;
        }
        case 'vless': {
            if (!proxy.uuid) return null;
            const params = new URLSearchParams();
            params.set('encryption', 'none');
            const net = proxy.transport?.type || 'tcp';
            params.set('type', net);
            if (proxy.tls?.reality?.enabled) {
                params.set('security', 'reality');
                if (proxy.tls.reality.public_key) params.set('pbk', proxy.tls.reality.public_key);
                if (proxy.tls.reality.short_id) params.set('sid', proxy.tls.reality.short_id);
            } else if (proxy.tls?.enabled) {
                params.set('security', 'tls');
            }
            if (proxy.tls?.server_name) params.set('sni', proxy.tls.server_name);
            if (proxy.tls?.utls?.fingerprint) params.set('fp', proxy.tls.utls.fingerprint);
            if (proxy.tls?.insecure) params.set('allowInsecure', '1');
            if (proxy.flow) params.set('flow', proxy.flow);
            if (net === 'ws') {
                if (proxy.transport?.path) params.set('path', proxy.transport.path);
                const wsHost = proxy.transport?.headers?.host || proxy.transport?.headers?.Host;
                if (wsHost) params.set('host', wsHost);
            } else if (net === 'grpc' && proxy.transport?.service_name) {
                params.set('serviceName', proxy.transport.service_name);
            }
            return `vless://${encodeURIComponent(proxy.uuid)}@${host}:${port}?${params.toString()}#${tag}`;
        }
        case 'trojan': {
            if (proxy.password === undefined) return null;
            const params = new URLSearchParams();
            const net = proxy.transport?.type || 'tcp';
            if (net !== 'tcp') params.set('type', net);
            if (proxy.tls?.server_name) params.set('sni', proxy.tls.server_name);
            if (proxy.tls?.insecure) params.set('allowInsecure', '1');
            if (net === 'ws' && proxy.transport?.path) params.set('path', proxy.transport.path);
            if (net === 'grpc' && proxy.transport?.service_name) params.set('serviceName', proxy.transport.service_name);
            const qs = params.toString();
            return `trojan://${encodeURIComponent(proxy.password)}@${host}:${port}${qs ? `?${qs}` : ''}#${tag}`;
        }
        case 'hysteria2': {
            const params = new URLSearchParams();
            if (proxy.tls?.server_name) params.set('sni', proxy.tls.server_name);
            if (proxy.tls?.insecure) params.set('insecure', '1');
            if (proxy.obfs?.type) {
                params.set('obfs', proxy.obfs.type);
                if (proxy.obfs.password) params.set('obfs-password', proxy.obfs.password);
            }
            if (proxy.ports) params.set('mport', proxy.ports);
            const qs = params.toString();
            const auth = proxy.password !== undefined && proxy.password !== null ? `${encodeURIComponent(proxy.password)}@` : '';
            return `hy2://${auth}${host}:${port}${qs ? `?${qs}` : ''}#${tag}`;
        }
        case 'hysteria': {
            const params = new URLSearchParams();
            if (proxy.auth_str) params.set('auth', proxy.auth_str);
            if (proxy.up_mbps) params.set('upmbps', String(proxy.up_mbps));
            if (proxy.down_mbps) params.set('downmbps', String(proxy.down_mbps));
            if (proxy.tls?.server_name) params.set('peer', proxy.tls.server_name);
            if (proxy.tls?.insecure) params.set('insecure', '1');
            if (proxy.obfs) params.set('obfsParam', proxy.obfs);
            return `hysteria://${host}:${port}?${params.toString()}#${tag}`;
        }
        case 'tuic': {
            if (!proxy.uuid) return null;
            const params = new URLSearchParams();
            if (proxy.tls?.server_name) params.set('sni', proxy.tls.server_name);
            if (proxy.congestion_control) params.set('congestion_control', proxy.congestion_control);
            if (proxy.udp_relay_mode) params.set('udp_relay_mode', proxy.udp_relay_mode);
            if (proxy.tls?.insecure) params.set('allowInsecure', '1');
            const auth = `${encodeURIComponent(proxy.uuid)}:${encodeURIComponent(proxy.password || '')}`;
            const qs = params.toString();
            return `tuic://${auth}@${host}:${port}${qs ? `?${qs}` : ''}#${tag}`;
        }
        case 'anytls': {
            if (proxy.password === undefined) return null;
            const params = new URLSearchParams();
            if (proxy.tls?.server_name) params.set('sni', proxy.tls.server_name);
            if (proxy.tls?.insecure) params.set('insecure', '1');
            const qs = params.toString();
            return `anytls://${encodeURIComponent(proxy.password)}@${host}:${port}${qs ? `?${qs}` : ''}#${tag}`;
        }
        case 'socks': {
            const auth = proxy.username !== undefined && proxy.username !== ''
                ? `${encodeURIComponent(proxy.username)}:${encodeURIComponent(proxy.password || '')}@`
                : '';
            const params = new URLSearchParams();
            if (proxy.tls?.enabled) {
                params.set('tls', '1');
                if (proxy.tls.server_name) params.set('sni', proxy.tls.server_name);
                if (proxy.tls.insecure) params.set('insecure', '1');
            }
            const qs = params.toString();
            return `socks5://${auth}${host}:${port}${qs ? `?${qs}` : ''}#${tag}`;
        }
        case 'http': {
            const scheme = proxy.tls?.enabled ? 'https-proxy' : 'http-proxy';
            const auth = proxy.username !== undefined && proxy.username !== ''
                ? `${encodeURIComponent(proxy.username)}:${encodeURIComponent(proxy.password || '')}@`
                : '';
            const params = new URLSearchParams();
            if (proxy.tls?.server_name) params.set('sni', proxy.tls.server_name);
            if (proxy.tls?.insecure) params.set('insecure', '1');
            const qs = params.toString();
            return `${scheme}://${auth}${host}:${port}${qs ? `?${qs}` : ''}#${tag}`;
        }
        case 'wireguard': {
            if (!proxy.private_key || !proxy.peer_public_key) return null;
            const params = new URLSearchParams();
            params.set('publicKey', proxy.peer_public_key);
            if (proxy.pre_shared_key) params.set('presharedKey', proxy.pre_shared_key);
            if (Array.isArray(proxy.local_address) && proxy.local_address.length > 0) {
                params.set('address', proxy.local_address.join(','));
            }
            if (proxy.mtu) params.set('mtu', String(proxy.mtu));
            if (Array.isArray(proxy.reserved)) params.set('reserved', proxy.reserved.join(','));
            return `wireguard://${encodeURIComponent(proxy.private_key)}@${host}:${port}?${params.toString()}#${tag}`;
        }
        default:
            return null;
    }
}
