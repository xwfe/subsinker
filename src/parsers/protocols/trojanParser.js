import { parseServerInfo, parseUrlParams, createTlsConfig, createTransportConfig } from '../../utils.js';

function safeDecode(value) {
    if (typeof value !== 'string') return value;
    try {
        return decodeURIComponent(value);
    } catch {
        return value;
    }
}

export function parseTrojan(url) {
    const { addressPart, params, name } = parseUrlParams(url);
    const atIdx = addressPart.lastIndexOf('@');
    const rawPassword = atIdx >= 0 ? addressPart.slice(0, atIdx) : '';
    const serverInfo = atIdx >= 0 ? addressPart.slice(atIdx + 1) : addressPart;
    const { host, port } = parseServerInfo(serverInfo);

    // Trojan requires TLS (or Reality) by protocol design
    if (!params.security) params.security = 'tls';
    const tls = createTlsConfig(params);
    const netType = typeof params.type === 'string' ? params.type.trim().toLowerCase() : '';
    const transport = netType && netType !== 'tcp' ? createTransportConfig(params) : undefined;
    const defaultHost = host && host.includes(':') ? `[${host}]` : host;
    return {
        type: 'trojan',
        tag: name || `Trojan ${defaultHost}:${port}`,
        server: host,
        server_port: port,
        password: safeDecode(rawPassword),
        tcp_fast_open: false,
        tls,
        transport,
        flow: params.flow ?? undefined
    };
}
