import { parseServerInfo, parseUrlParams, parseBool, parseMaybeNumber } from '../../utils.js';

function safeDecode(value) {
    if (typeof value !== 'string' || !value) return value;
    try {
        return decodeURIComponent(value);
    } catch {
        return value;
    }
}

/**
 * Parse editable `snell://` share URI (supporting both `snell://server:port?psk=...`
 * and `snell://psk@server:port?version=...&obfs=...&obfs-host=...`).
 */
export function parseSnell(url) {
    const { addressPart, params, name } = parseUrlParams(url);
    const atIdx = addressPart.lastIndexOf('@');

    let psk = '';
    let serverInfo = addressPart;
    if (atIdx >= 0) {
        psk = safeDecode(addressPart.slice(0, atIdx));
        serverInfo = addressPart.slice(atIdx + 1);
    }
    if (!psk && params.psk !== undefined) {
        psk = params.psk;
    }

    const { host, port } = parseServerInfo(serverInfo);
    const versionNum = parseMaybeNumber(params.version);
    const version = versionNum !== undefined ? versionNum : (params.version || undefined);

    const obfsMode = params.obfs || params['obfs-mode'];
    const obfsHost = params['obfs-host'] || params.host;
    const obfsOpts = obfsMode
        ? {
            mode: obfsMode,
            ...(obfsHost ? { host: obfsHost } : {})
        }
        : undefined;

    const udp = params.udp !== undefined ? parseBool(params.udp) : undefined;
    const tfo = (params.tfo ?? params['fast-open']) !== undefined
        ? parseBool(params.tfo ?? params['fast-open'])
        : undefined;
    const mptcp = params.mptcp !== undefined ? parseBool(params.mptcp) : undefined;
    const reuse = (params.reuse ?? params.Reuse) !== undefined
        ? parseBool(params.reuse ?? params.Reuse)
        : undefined;

    const defaultHost = host && host.includes(':') ? `[${host}]` : host;

    return {
        tag: name || `Snell ${defaultHost}:${port}`,
        type: 'snell',
        server: host,
        server_port: port,
        psk,
        ...(version !== undefined ? { version } : {}),
        ...(obfsOpts ? { obfs_opts: obfsOpts } : {}),
        ...(udp !== undefined ? { udp } : {}),
        ...(tfo !== undefined ? { tfo } : {}),
        ...(mptcp !== undefined ? { mptcp } : {}),
        ...(reuse !== undefined ? { reuse } : {})
    };
}
