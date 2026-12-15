import { decodeBase64 } from '../../utils.js';

function decodeUrlSafeBase64(value) {
    if (!value || typeof value !== 'string') return '';
    const compact = value.trim().replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/');
    if (!compact) return '';
    const padded = compact + '='.repeat((4 - (compact.length % 4)) % 4);
    return decodeBase64(padded);
}

export function parseSsr(url) {
    try {
        const rawPayload = url.slice(url.indexOf('://') + 3).split('#')[0].trim();
        let hashFragment = '';
        const hashIdx = url.indexOf('#');
        if (hashIdx !== -1) {
            try {
                hashFragment = decodeURIComponent(url.slice(hashIdx + 1));
            } catch {
                hashFragment = url.slice(hashIdx + 1);
            }
        }

        const decoded = decodeUrlSafeBase64(rawPayload);
        if (!decoded) return null;

        const slashQueryIdx = decoded.indexOf('/?');
        const qIdx = slashQueryIdx !== -1 ? slashQueryIdx : decoded.indexOf('?');
        const mainPart = qIdx !== -1 ? decoded.slice(0, qIdx).replace(/\/$/, '') : decoded.replace(/\/$/, '');
        const queryString = qIdx !== -1
            ? decoded.slice(slashQueryIdx !== -1 ? slashQueryIdx + 2 : qIdx + 1)
            : '';

        // Parse from the right so IPv6 literals containing colons remain intact.
        const segments = mainPart.split(':');
        if (segments.length < 6) return null;

        const passwordB64 = segments.pop();
        const obfs = segments.pop();
        const method = segments.pop();
        const protocol = segments.pop();
        const portStr = segments.pop();
        let server = segments.join(':');
        if (server.startsWith('[') && server.endsWith(']')) {
            server = server.slice(1, -1);
        }

        const port = parseInt(portStr, 10);
        if (!server || !Number.isInteger(port) || port < 1 || port > 65535) {
            return null;
        }

        const password = decodeUrlSafeBase64(passwordB64);
        const params = new URLSearchParams(queryString);
        const remarks = params.get('remarks') ? decodeUrlSafeBase64(params.get('remarks')) : '';
        const obfsParam = params.get('obfsparam') ? decodeUrlSafeBase64(params.get('obfsparam')) : undefined;
        const protocolParam = params.get('protoparam') ? decodeUrlSafeBase64(params.get('protoparam')) : undefined;
        const defaultHost = server.includes(':') ? `[${server}]` : server;

        return {
            tag: (hashFragment || remarks || `SSR ${defaultHost}:${port}`).trim(),
            type: 'ssr',
            server,
            server_port: port,
            method,
            password,
            protocol,
            ...(protocolParam ? { protocol_param: protocolParam } : {}),
            obfs,
            ...(obfsParam ? { obfs_param: obfsParam } : {}),
            udp: true
        };
    } catch {
        return null;
    }
}
