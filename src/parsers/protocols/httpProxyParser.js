import { decodeBase64, parseBool, parseServerInfo, parseUrlParams } from '../../utils.js';

function decodeSafe(value) {
    if (!value) return value;
    try {
        return decodeURIComponent(value);
    } catch {
        return value;
    }
}

function parseAuth(rawAuth) {
    if (!rawAuth) return {};
    const decoded = decodeSafe(rawAuth);
    const colonIndex = decoded.indexOf(':');
    if (colonIndex !== -1) {
        return {
            username: decoded.slice(0, colonIndex),
            password: decoded.slice(colonIndex + 1)
        };
    }

    const compact = rawAuth.replace(/-/g, '+').replace(/_/g, '/');
    const padded = compact + '='.repeat((4 - (compact.length % 4)) % 4);
    if (/^[A-Za-z0-9+/=]+$/.test(padded)) {
        try {
            const b64 = decodeBase64(padded);
            const idx = b64.indexOf(':');
            if (idx !== -1) {
                return {
                    username: b64.slice(0, idx),
                    password: b64.slice(idx + 1)
                };
            }
        } catch {
            // Treat as username without password.
        }
    }

    return { username: decoded };
}

export function parseHttpProxy(url) {
    const scheme = url.split('://')[0].toLowerCase();
    const defaultTls = scheme === 'https-proxy' || scheme === 'http+tls';
    const { addressPart, params, name } = parseUrlParams(url);
    const cleanAddress = addressPart.replace(/\/+$/, '');
    const atIndex = cleanAddress.lastIndexOf('@');
    const rawAuth = atIndex !== -1 ? cleanAddress.slice(0, atIndex) : '';
    const serverInfo = atIndex !== -1 ? cleanAddress.slice(atIndex + 1) : cleanAddress;

    let { host, port } = parseServerInfo(serverInfo);
    if (!host && serverInfo && !serverInfo.includes(':')) {
        host = serverInfo;
        port = defaultTls ? 443 : 80;
    } else if (host && Number.isNaN(port)) {
        host = serverInfo.startsWith('[') && serverInfo.endsWith(']')
            ? serverInfo.slice(1, -1)
            : serverInfo;
        port = defaultTls ? 443 : 80;
    }

    if (!host || !Number.isInteger(port) || port < 1 || port > 65535) {
        return null;
    }

    const { username, password } = parseAuth(rawAuth);
    const tlsEnabled = parseBool(params.tls, defaultTls) || params.security === 'tls';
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
    const defaultHost = host.includes(':') ? `[${host}]` : host;

    return {
        tag: name || `${tlsEnabled ? 'HTTPS' : 'HTTP'} ${defaultHost}:${port}`,
        type: 'http',
        server: host,
        server_port: port,
        ...(username !== undefined && username !== '' ? { username } : {}),
        ...(password !== undefined && password !== '' ? { password } : {}),
        ...(tls ? { tls } : {})
    };
}
