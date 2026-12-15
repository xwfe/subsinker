import { decodeBase64, parseBool, parseServerInfo, parseUrlParams } from '../../utils.js';

function decodeSafe(value) {
    if (!value) return value;
    try {
        return decodeURIComponent(value);
    } catch {
        return value;
    }
}

function decodeSocksCredentials(rawAuth) {
    if (!rawAuth) return {};
    const decodedAuth = decodeSafe(rawAuth);
    const colonIndex = decodedAuth.indexOf(':');
    if (colonIndex !== -1) {
        return {
            username: decodedAuth.slice(0, colonIndex),
            password: decodedAuth.slice(colonIndex + 1)
        };
    }

    // Some clients share SOCKS links with URL-safe Base64 user:pass before @.
    const compact = rawAuth.replace(/-/g, '+').replace(/_/g, '/');
    const padded = compact + '='.repeat((4 - (compact.length % 4)) % 4);
    if (/^[A-Za-z0-9+/=]+$/.test(padded)) {
        try {
            const b64Decoded = decodeBase64(padded);
            const idx = b64Decoded.indexOf(':');
            if (idx !== -1) {
                return {
                    username: b64Decoded.slice(0, idx),
                    password: b64Decoded.slice(idx + 1)
                };
            }
        } catch {
            // Fall back to username-only when rawAuth is not valid Base64.
        }
    }

    return { username: decodedAuth };
}

export function parseSocks(url) {
    const { addressPart, params, name } = parseUrlParams(url);
    const atIndex = addressPart.lastIndexOf('@');
    const rawAuth = atIndex !== -1 ? addressPart.slice(0, atIndex) : '';
    const serverInfo = atIndex !== -1 ? addressPart.slice(atIndex + 1) : addressPart;
    const { host, port } = parseServerInfo(serverInfo);

    if (!host || !Number.isInteger(port) || port < 1 || port > 65535) {
        return null;
    }

    const { username, password } = decodeSocksCredentials(rawAuth);
    const tlsEnabled = parseBool(params.tls, false) || params.security === 'tls';
    const insecure = parseBool(
        params['skip-cert-verify'] ?? params.insecure ?? params.allowInsecure ?? params.allow_insecure,
        false
    );
    const tls = tlsEnabled
        ? {
            enabled: true,
            ...(params.sni || params.peer ? { server_name: params.sni || params.peer } : {}),
            insecure
        }
        : undefined;
    const udp = params.udp !== undefined ? parseBool(params.udp) : true;
    const defaultHost = host.includes(':') ? `[${host}]` : host;

    return {
        tag: name || `SOCKS5 ${defaultHost}:${port}`,
        type: 'socks',
        version: '5',
        server: host,
        server_port: port,
        ...(username !== undefined && username !== '' ? { username } : {}),
        ...(password !== undefined && password !== '' ? { password } : {}),
        ...(tls ? { tls } : {}),
        ...(udp !== undefined ? { udp } : {})
    };
}
