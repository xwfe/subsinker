import { parseServerInfo, parseUrlParams, createTlsConfig, parseMaybeNumber, parseArray, parseBool } from '../../utils.js';

function decodeHy2Userinfo(rawUserinfo) {
    if (typeof rawUserinfo !== 'string') return rawUserinfo;
    const colonIdx = rawUserinfo.indexOf(':');
    if (colonIdx >= 0) {
        const rawUser = rawUserinfo.slice(0, colonIdx);
        const rawPass = rawUserinfo.slice(colonIdx + 1);
        let user = rawUser;
        let pass = rawPass;
        try { user = decodeURIComponent(rawUser); } catch { /* keep literal */ }
        try { pass = decodeURIComponent(rawPass); } catch { /* keep literal */ }
        return `${user}:${pass}`;
    }
    try {
        return decodeURIComponent(rawUserinfo);
    } catch {
        return rawUserinfo;
    }
}

export function parseHysteria2(url) {
    const { addressPart, params, name } = parseUrlParams(url);
    let host;
    let port;
    let password = null;

    const atIdx = addressPart.lastIndexOf('@');
    if (atIdx >= 0) {
        const rawUserinfo = addressPart.slice(0, atIdx);
        const serverInfo = addressPart.slice(atIdx + 1);
        const parsed = parseServerInfo(serverInfo);
        host = parsed.host;
        port = parsed.port;
        password = decodeHy2Userinfo(rawUserinfo);
    } else {
        const parsed = parseServerInfo(addressPart);
        host = parsed.host;
        port = parsed.port;
        password = params.auth;
    }

    // Hysteria2 requires TLS by protocol design
    if (!params.security) params.security = 'tls';
    const tls = createTlsConfig(params);
    const obfs = {};
    if (params.obfs || params['obfs-password']) {
        obfs.type = params.obfs;
        if (params['obfs-password']) {
            obfs.password = params['obfs-password'];
        }
    }

    const hopInterval = parseMaybeNumber(params['hop-interval'] ?? params['hop_interval']);
    const defaultHost = host && host.includes(':') ? `[${host}]` : host;

    return {
        tag: name || `Hysteria2 ${defaultHost}:${port}`,
        type: 'hysteria2',
        server: host,
        server_port: port,
        password: password,
        tls,
        obfs: Object.keys(obfs).length > 0 ? obfs : undefined,
        auth: params.auth,
        recv_window_conn: params.recv_window_conn,
        up: params.up ?? (params.upmbps ? parseMaybeNumber(params.upmbps) : undefined),
        down: params.down ?? (params.downmbps ? parseMaybeNumber(params.downmbps) : undefined),
        ports: params.mport || params.ports,
        hop_interval: hopInterval,
        alpn: parseArray(params.alpn),
        fast_open: parseBool(params['fast-open'])
    };
}
