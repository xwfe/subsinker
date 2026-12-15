import { parseArray, parseBool, parseMaybeNumber, parseServerInfo, parseUrlParams } from '../../utils.js';
import { parseHysteria2 } from './hysteria2Parser.js';

export function parseHysteria(url) {
    const scheme = url.split('://')[0].toLowerCase();
    if (scheme !== 'hysteria') {
        return parseHysteria2(url);
    }

    const { addressPart, params, name } = parseUrlParams(url);
    const hasV1Marker = Boolean(
        params.protocol ||
        params.obfsParam ||
        params.auth_str ||
        params['auth-str'] ||
        (!addressPart.includes('@') && (params.auth || params.upmbps || params.downmbps || params.peer))
    );

    // Some providers emit Hysteria2 share links under the hysteria:// scheme.
    if (!hasV1Marker) {
        return parseHysteria2(url);
    }

    const serverInfo = addressPart.includes('@') ? addressPart.split('@')[1] : addressPart;
    const { host, port } = parseServerInfo(serverInfo);
    if (!host || !Number.isInteger(port) || port < 1 || port > 65535) {
        return null;
    }

    const authStr = params.auth || params.auth_str || params['auth-str'] ||
        (addressPart.includes('@') ? decodeURIComponent(addressPart.split('@')[0]) : undefined);
    const upMbps = parseMaybeNumber(params.upmbps ?? params.up) ?? 50;
    const downMbps = parseMaybeNumber(params.downmbps ?? params.down) ?? 200;
    const obfs = params.obfsParam || (params.obfs && params.obfs !== 'xplus' ? params.obfs : undefined);
    const alpn = parseArray(params.alpn);
    const insecure = parseBool(params.insecure ?? params.allowInsecure ?? params['skip-cert-verify'], false);
    const sni = params.peer || params.sni;
    const defaultHost = host.includes(':') ? `[${host}]` : host;

    return {
        tag: name || `Hysteria ${defaultHost}:${port}`,
        type: 'hysteria',
        server: host,
        server_port: port,
        ...(authStr ? { auth_str: authStr } : {}),
        up_mbps: upMbps,
        down_mbps: downMbps,
        ...(obfs ? { obfs } : {}),
        ...(params.protocol ? { protocol: params.protocol } : {}),
        tls: {
            enabled: true,
            ...(sni ? { server_name: sni } : {}),
            ...(alpn ? { alpn } : {}),
            insecure
        },
        ...(params['fast-open'] !== undefined ? { fast_open: parseBool(params['fast-open']) } : {}),
        ...(params.recv_window_conn !== undefined ? { recv_window_conn: parseMaybeNumber(params.recv_window_conn) } : {}),
        ...(params.recv_window !== undefined ? { recv_window: parseMaybeNumber(params.recv_window) } : {})
    };
}
