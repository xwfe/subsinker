import { parseArray, parseBool, parseMaybeNumber, parseServerInfo, parseUrlParams } from '../../utils.js';

function getParam(params, keys) {
    for (const key of keys) {
        if (params[key] !== undefined && params[key] !== '') {
            return params[key];
        }
    }
    return undefined;
}

function parseReserved(raw) {
    if (!raw) return undefined;
    if (Array.isArray(raw)) return raw;
    const str = String(raw).trim();
    if (/^\d+(\s*,\s*\d+){2}$/.test(str)) {
        return str.split(',').map(n => parseInt(n.trim(), 10));
    }
    return str;
}

export function parseWireguard(url) {
    const { addressPart, params, name } = parseUrlParams(url);
    const atIndex = addressPart.lastIndexOf('@');
    const userPrivateKey = atIndex !== -1 ? decodeURIComponent(addressPart.slice(0, atIndex)) : undefined;
    const serverInfo = atIndex !== -1 ? addressPart.slice(atIndex + 1) : addressPart;
    const { host, port } = parseServerInfo(serverInfo);

    if (!host || !Number.isInteger(port) || port < 1 || port > 65535) {
        return null;
    }

    const privateKey = userPrivateKey || getParam(params, ['privateKey', 'privatekey', 'private_key', 'private-key']);
    const publicKey = getParam(params, ['publicKey', 'publickey', 'peer_public_key', 'public-key', 'pbk']);
    if (!privateKey || !publicKey) {
        return null;
    }

    const preSharedKey = getParam(params, ['presharedKey', 'presharedkey', 'pre_shared_key', 'pre-shared-key', 'psk']);
    const rawAddresses = parseArray(getParam(params, ['address', 'ip', 'local_address'])) || ['10.0.0.2/32'];
    const explicitIpv6 = getParam(params, ['ipv6']);
    if (explicitIpv6 && !rawAddresses.includes(explicitIpv6)) {
        rawAddresses.push(explicitIpv6);
    }

    const ipv4 = rawAddresses.find(addr => !addr.includes(':'));
    const ipv6 = rawAddresses.find(addr => addr.includes(':'));
    const mtu = parseMaybeNumber(getParam(params, ['mtu']));
    const reserved = parseReserved(getParam(params, ['reserved']));
    const udp = parseBool(getParam(params, ['udp']), true);
    const remoteDnsResolve = parseBool(getParam(params, ['remote-dns-resolve', 'remote_dns_resolve']));
    const dns = parseArray(getParam(params, ['dns']));
    const defaultHost = host.includes(':') ? `[${host}]` : host;

    return {
        tag: name || `WireGuard ${defaultHost}:${port}`,
        type: 'wireguard',
        server: host,
        server_port: port,
        private_key: privateKey,
        peer_public_key: publicKey,
        ...(preSharedKey ? { pre_shared_key: preSharedKey } : {}),
        local_address: rawAddresses,
        ...(ipv4 ? { ip: ipv4.split('/')[0] } : {}),
        ...(ipv6 ? { ipv6: ipv6.split('/')[0] } : {}),
        ...(mtu !== undefined ? { mtu } : {}),
        ...(reserved !== undefined ? { reserved } : {}),
        ...(remoteDnsResolve !== undefined ? { remote_dns_resolve: remoteDnsResolve } : {}),
        ...(dns ? { dns } : {}),
        udp
    };
}
