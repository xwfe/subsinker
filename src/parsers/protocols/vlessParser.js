import { parseServerInfo, parseUrlParams, createTlsConfig, createTransportConfig, parseBool } from '../../utils.js';

function safeDecode(value) {
    if (typeof value !== 'string') return value;
    try {
        return decodeURIComponent(value);
    } catch {
        return value;
    }
}

export function parseVless(url) {
    const { addressPart, params, name } = parseUrlParams(url);
    const atIdx = addressPart.lastIndexOf('@');
    const rawUuid = atIdx >= 0 ? addressPart.slice(0, atIdx) : '';
    const serverInfo = atIdx >= 0 ? addressPart.slice(atIdx + 1) : addressPart;
    const { host, port } = parseServerInfo(serverInfo);

    const tls = createTlsConfig(params);
    const netType = typeof params.type === 'string' ? params.type.trim().toLowerCase() : '';
    const transport = netType && netType !== 'tcp' ? createTransportConfig(params) : undefined;

    // `udp` is a Clash-only flag; ClashConfigBuilder reads it, SingboxConfigBuilder strips it.
    const udp = params.udp !== undefined ? parseBool(params.udp) : undefined;
    const encryption = params.encryption && params.encryption !== 'none'
        ? params.encryption
        : undefined;

    const defaultHost = host && host.includes(':') ? `[${host}]` : host;

    return {
        type: 'vless',
        tag: name || `VLESS ${defaultHost}:${port}`,
        server: host,
        server_port: port,
        uuid: safeDecode(rawUuid),
        tcp_fast_open: false,
        tls,
        transport,
        flow: params.flow ?? undefined,
        ...(encryption ? { encryption } : {}),
        ...(udp !== undefined ? { udp } : {})
    };
}
