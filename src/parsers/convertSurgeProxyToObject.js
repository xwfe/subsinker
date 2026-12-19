/**
 * Parse Surge, Loon, Surfboard, and Quantumult X proxy line formats
 * and convert them back into internal proxy representation for bidirectional conversion.
 */

function stripQuotes(value) {
    if (typeof value !== 'string') return value;
    const t = value.trim();
    if ((t.startsWith('"') && t.endsWith('"')) || (t.startsWith("'") && t.endsWith("'"))) {
        return t.slice(1, -1).replace(/\\"/g, '"').replace(/\\\\/g, '\\');
    }
    return t;
}

function parseParams(parts) {
    const params = {};
    for (const part of parts) {
        const trimmed = part.trim();
        const eqIndex = trimmed.indexOf('=');
        if (eqIndex > 0) {
            const key = trimmed.slice(0, eqIndex).trim();
            const value = stripQuotes(trimmed.slice(eqIndex + 1).trim());
            params[key] = value;
        }
    }
    return params;
}

function parseBool(value) {
    if (value === undefined || value === null) return false;
    if (value === true || value === 1) return true;
    if (typeof value === 'string') {
        const lower = value.toLowerCase();
        return lower === 'true' || lower === '1' || lower === 'yes';
    }
    return false;
}

const QUANX_PROTO_PREFIX_RE = /^(shadowsocks|vmess|trojan|http|socks5)\s*=\s*([^,]+),/i;

export function convertQuanxProxyToObject(line) {
    if (!line || typeof line !== 'string') return null;
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith(';')) return null;

    const match = trimmed.match(QUANX_PROTO_PREFIX_RE);
    if (!match) return null;

    const proto = match[1].toLowerCase();
    const hostPortStr = match[2].trim();
    const lastColon = hostPortStr.lastIndexOf(':');
    if (lastColon <= 0) return null;

    const server = hostPortStr.slice(0, lastColon).trim().replace(/^\[|\]$/g, '');
    const port = parseInt(hostPortStr.slice(lastColon + 1).trim(), 10);
    if (!server || Number.isNaN(port)) return null;

    const firstComma = trimmed.indexOf(',');
    const paramParts = firstComma > 0 ? trimmed.slice(firstComma + 1).split(',').map(p => p.trim()) : [];
    const params = parseParams(paramParts);
    const tag = params.tag || `${proto}-${server}:${port}`;
    const insecure = params['tls-verification'] !== undefined ? !parseBool(params['tls-verification']) : false;
    const overTls = parseBool(params['over-tls']) || params.obfs === 'wss' || params.obfs === 'over-tls';
    const sni = params['tls-host'] || params['obfs-host'] || '';

    if (proto === 'shadowsocks') {
        if (params['ssr-protocol']) {
            return {
                tag,
                type: 'ssr',
                server,
                server_port: port,
                method: params.method,
                password: params.password || '',
                protocol: params['ssr-protocol'],
                ...(params['ssr-protocol-param'] ? { protocol_param: params['ssr-protocol-param'] } : {}),
                obfs: params.obfs || 'plain',
                ...(params['obfs-host'] ? { obfs_param: params['obfs-host'] } : {}),
                udp: params['udp-relay'] !== undefined ? parseBool(params['udp-relay']) : true
            };
        }
        return {
            tag,
            type: 'shadowsocks',
            server,
            server_port: port,
            method: params.method,
            password: params.password || '',
            network: 'tcp',
            tcp_fast_open: parseBool(params['fast-open']),
            ...(params.obfs && (params.obfs === 'http' || params.obfs === 'tls') ? {
                plugin: 'obfs',
                plugin_opts: {
                    mode: params.obfs,
                    ...(params['obfs-host'] ? { host: params['obfs-host'] } : {})
                }
            } : {})
        };
    }

    if (proto === 'vmess') {
        const isWs = params.obfs === 'ws' || params.obfs === 'wss';
        return {
            tag,
            type: 'vmess',
            server,
            server_port: port,
            uuid: params.password || params.uuid,
            alter_id: 0,
            security: params.method || 'auto',
            network: 'tcp',
            tcp_fast_open: parseBool(params['fast-open']),
            ...(overTls ? {
                tls: {
                    enabled: true,
                    server_name: sni || server,
                    insecure
                }
            } : {}),
            ...(isWs ? {
                transport: {
                    type: 'ws',
                    path: params['obfs-uri'] || '/',
                    ...(params['obfs-host'] ? { headers: { host: params['obfs-host'] } } : {})
                }
            } : {})
        };
    }

    if (proto === 'trojan') {
        const isWs = params.obfs === 'ws' || params.obfs === 'wss';
        return {
            tag,
            type: 'trojan',
            server,
            server_port: port,
            password: params.password || '',
            network: 'tcp',
            tcp_fast_open: parseBool(params['fast-open']),
            tls: {
                enabled: true,
                server_name: sni || server,
                insecure
            },
            ...(isWs ? {
                transport: {
                    type: 'ws',
                    path: params['obfs-uri'] || '/',
                    ...(params['obfs-host'] ? { headers: { host: params['obfs-host'] } } : {})
                }
            } : {})
        };
    }

    if (proto === 'http') {
        return {
            tag,
            type: 'http',
            server,
            server_port: port,
            ...(params.username ? { username: params.username } : {}),
            ...(params.password ? { password: params.password } : {}),
            ...(overTls ? {
                tls: {
                    enabled: true,
                    server_name: sni || server,
                    insecure
                }
            } : {})
        };
    }

    if (proto === 'socks5') {
        return {
            tag,
            type: 'socks',
            version: '5',
            server,
            server_port: port,
            ...(params.username ? { username: params.username } : {}),
            ...(params.password ? { password: params.password } : {}),
            ...(overTls ? {
                tls: {
                    enabled: true,
                    server_name: sni || server,
                    insecure
                }
            } : {}),
            udp: params['udp-relay'] !== undefined ? parseBool(params['udp-relay']) : true
        };
    }

    return null;
}

export function convertSurgeProxyToObject(line) {
    if (!line || typeof line !== 'string') return null;

    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith(';')) {
        return null;
    }

    if (QUANX_PROTO_PREFIX_RE.test(trimmed)) {
        return convertQuanxProxyToObject(trimmed);
    }

    const eqIndex = trimmed.indexOf('=');
    if (eqIndex === -1) return null;

    const tag = trimmed.slice(0, eqIndex).trim();
    const rest = trimmed.slice(eqIndex + 1).trim();

    const parts = rest.split(',').map(p => p.trim());
    if (parts.length < 3) return null;

    const type = parts[0].toLowerCase();
    const server = parts[1];
    const port = parseInt(parts[2], 10);

    if (!server || isNaN(port)) return null;

    const tail = parts.slice(3);
    const positionalArgs = tail.filter(p => !p.includes('=')).map(stripQuotes);
    const params = parseParams(tail);

    const buildTls = () => {
        const tlsOn = parseBool(params.tls) || parseBool(params['over-tls']);
        if (!tlsOn) return undefined;
        return {
            enabled: true,
            server_name: params.sni || params['tls-name'] || params['server-name'] || server,
            insecure: parseBool(params['skip-cert-verify']),
            alpn: params.alpn ? params.alpn.split(',').map(a => a.trim()) : undefined
        };
    };

    const buildTransport = () => {
        const wsPath = params['ws-path'] || params.path;
        const isWs = params.ws === 'true' || params.transport === 'ws' || Boolean(wsPath);
        if (isWs) {
            const rawHost = params['ws-headers']
                ? params['ws-headers'].replace(/^Host\s*:\s*/i, '')
                : (params.host || '');
            return {
                type: 'ws',
                path: wsPath || '/',
                headers: rawHost ? { host: rawHost } : undefined
            };
        }
        if (params['grpc-service-name']) {
            return {
                type: 'grpc',
                service_name: params['grpc-service-name']
            };
        }
        return undefined;
    };

    const attachDialer = (obj) => {
        if (obj && params['underlying-proxy']) {
            obj['dialer-proxy'] = params['underlying-proxy'];
        }
        return obj;
    };

    switch (type) {
        case 'ss':
        case 'shadowsocks':
            return attachDialer({
                tag,
                type: 'shadowsocks',
                server,
                server_port: port,
                method: params['encrypt-method'] || params.method || params.cipher || positionalArgs[0],
                password: params.password ?? positionalArgs[1],
                network: 'tcp',
                tcp_fast_open: parseBool(params.tfo || params['tcp-fast-open'] || params['fast-open'])
            });

        case 'ssr':
        case 'shadowsocksr':
            return attachDialer({
                tag,
                type: 'ssr',
                server,
                server_port: port,
                method: params['encrypt-method'] || params.method || positionalArgs[0],
                password: params.password ?? positionalArgs[1],
                protocol: params.protocol || 'origin',
                ...(params['protocol-param'] ? { protocol_param: params['protocol-param'] } : {}),
                obfs: params.obfs || 'plain',
                ...(params['obfs-param'] ? { obfs_param: params['obfs-param'] } : {}),
                udp: params.udp !== undefined ? parseBool(params.udp) : true
            });

        case 'vmess':
            return attachDialer({
                tag,
                type: 'vmess',
                server,
                server_port: port,
                uuid: params.username || params.uuid || positionalArgs[1] || positionalArgs[0],
                alter_id: parseInt(params.alterId, 10) || 0,
                security: params.cipher || params.security || (positionalArgs.length >= 2 ? positionalArgs[0] : 'auto') || 'auto',
                network: 'tcp',
                tcp_fast_open: parseBool(params.tfo || params['tcp-fast-open'] || params['fast-open']),
                tls: buildTls(),
                transport: buildTransport()
            });

        case 'trojan':
            return attachDialer({
                tag,
                type: 'trojan',
                server,
                server_port: port,
                password: params.password ?? positionalArgs[0],
                network: 'tcp',
                tcp_fast_open: parseBool(params.tfo || params['tcp-fast-open'] || params['fast-open']),
                tls: {
                    enabled: true,
                    server_name: params.sni || params['tls-name'] || params['server-name'] || server,
                    insecure: parseBool(params['skip-cert-verify']),
                    alpn: params.alpn ? params.alpn.split(',').map(a => a.trim()) : undefined
                },
                transport: buildTransport()
            });

        case 'tuic':
            return attachDialer({
                tag,
                type: 'tuic',
                server,
                server_port: port,
                uuid: params.uuid ?? positionalArgs[0],
                password: params.password ?? positionalArgs[1],
                congestion_control: params['congestion-controller'] || params.congestion_control,
                udp_relay_mode: params['udp-relay-mode'],
                tls: {
                    enabled: true,
                    server_name: params.sni || params['tls-name'] || params['server-name'] || server,
                    insecure: parseBool(params['skip-cert-verify']),
                    alpn: params.alpn ? params.alpn.split(',').map(a => a.trim()) : undefined
                }
            });

        case 'hysteria2':
        case 'hy2': {
            const obfsPwd = params['obfs-password'] || params['salamander-password'];
            return attachDialer({
                tag,
                type: 'hysteria2',
                server,
                server_port: port,
                password: params.password ?? positionalArgs[0],
                tls: {
                    enabled: true,
                    server_name: params.sni || params['tls-name'] || params['server-name'] || server,
                    insecure: parseBool(params['skip-cert-verify']),
                    alpn: params.alpn ? params.alpn.split(',').map(a => a.trim()) : undefined
                },
                obfs: obfsPwd ? {
                    type: params.obfs || 'salamander',
                    password: obfsPwd
                } : undefined
            });
        }

        case 'socks5':
        case 'socks5-tls': {
            const username = params.username ?? positionalArgs[0];
            const password = params.password ?? positionalArgs[1];
            const tlsEnabled = type === 'socks5-tls' || parseBool(params.tls) || parseBool(params['over-tls']);
            return attachDialer({
                tag,
                type: 'socks',
                version: '5',
                server,
                server_port: port,
                ...(username ? { username } : {}),
                ...(password ? { password } : {}),
                ...(tlsEnabled ? {
                    tls: {
                        enabled: true,
                        server_name: params.sni || params['tls-name'] || params['server-name'] || server,
                        insecure: parseBool(params['skip-cert-verify'])
                    }
                } : {}),
                udp: params.udp !== undefined ? parseBool(params.udp) : (params['udp-relay'] !== undefined ? parseBool(params['udp-relay']) : true)
            });
        }

        case 'http':
        case 'https': {
            const username = params.username ?? positionalArgs[0];
            const password = params.password ?? positionalArgs[1];
            const tlsEnabled = type === 'https' || parseBool(params.tls) || parseBool(params['over-tls']);
            return attachDialer({
                tag,
                type: 'http',
                server,
                server_port: port,
                ...(username ? { username } : {}),
                ...(password ? { password } : {}),
                ...(tlsEnabled ? {
                    tls: {
                        enabled: true,
                        server_name: params.sni || params['tls-name'] || params['server-name'] || server,
                        insecure: parseBool(params['skip-cert-verify'])
                    }
                } : {})
            });
        }

        case 'snell':
            return attachDialer({
                tag,
                type: 'snell',
                server,
                server_port: port,
                psk: params.psk,
                ...(params.version ? { version: parseInt(params.version, 10) || params.version } : {}),
                ...(params.obfs ? {
                    obfs_opts: {
                        mode: params.obfs,
                        ...(params['obfs-host'] ? { host: params['obfs-host'] } : {})
                    }
                } : {})
            });

        case 'direct':
        case 'reject':
        case 'reject-tinygif':
            return null;

        default:
            console.warn(`Unsupported Surge/Loon proxy type: ${type}`);
            return null;
    }
}
