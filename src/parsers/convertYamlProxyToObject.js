export function convertYamlProxyToObject(p) {
    if (!p || typeof p !== 'object' || !p.type) return null;
    const type = String(p.type).toLowerCase();
    const name = p.name || p.tag || 'proxy';
    const toArray = (value) => {
        if (value === undefined || value === null) return undefined;
        return Array.isArray(value) ? value : [value];
    };
    switch (type) {
        case 'ss':
        case 'shadowsocks':
            return {
                tag: name,
                type: 'shadowsocks',
                server: p.server,
                server_port: parseInt(p.port),
                method: p.cipher || p.method,
                password: p.password,
                network: 'tcp',
                tcp_fast_open: !!p['fast-open'],
                udp: typeof p.udp !== 'undefined' ? !!p.udp : undefined,
                plugin: p.plugin,
                plugin_opts: p['plugin-opts']
            };
        case 'vmess': {
            const tlsEnabled = !!p.tls;
            const tls = tlsEnabled
                ? {
                    enabled: true,
                    server_name: p.servername || p.sni,
                    insecure: !!p['skip-cert-verify']
                }
                : { enabled: false };
            const transport = (() => {
                const net = p.network || p['network-type'];
                if (net === 'ws') {
                    const w = p['ws-opts'] || {};
                    return { type: 'ws', path: w.path, headers: w.headers };
                }
                if (net === 'grpc') {
                    const g = p['grpc-opts'] || {};
                    return { type: 'grpc', service_name: g['grpc-service-name'] };
                }
                if (net === 'http') {
                    const h = p['http-opts'] || {};
                    return { type: 'http', method: h.method || 'GET', path: h.path, headers: h.headers };
                }
                if (net === 'h2') {
                    const h2 = p['h2-opts'] || {};
                    return { type: 'h2', path: h2.path, host: h2.host };
                }
                return undefined;
            })();
            return {
                tag: name,
                type: 'vmess',
                server: p.server,
                server_port: parseInt(p.port),
                uuid: p.uuid,
                alter_id: typeof p.alterId !== 'undefined' ? parseInt(p.alterId) : 0,
                security: p.cipher || p.security || 'auto',
                network: transport?.type || p.network || 'tcp',
                tcp_fast_open: typeof p['fast-open'] !== 'undefined' ? !!p['fast-open'] : false,
                transport,
                tls,
                udp: typeof p.udp !== 'undefined' ? !!p.udp : undefined,
                packet_encoding: p['packet-encoding'],
                alpn: toArray(p.alpn)
            };
        }
        case 'vless': {
            const tlsEnabled = !!p.tls;
            const reality = p['reality-opts'];
            const tls = tlsEnabled
                ? {
                    enabled: true,
                    server_name: p.servername || p.sni,
                    insecure: !!p['skip-cert-verify'],
                    ...(reality
                        ? { reality: { enabled: true, public_key: reality['public-key'], short_id: reality['short-id'] } }
                        : {})
                }
                : { enabled: false };
            if (p['client-fingerprint']) {
                tls.utls = {
                    enabled: true,
                    fingerprint: p['client-fingerprint']
                };
            }
            const transport = (() => {
                const net = p.network;
                if (net === 'ws') {
                    const w = p['ws-opts'] || {};
                    return { type: 'ws', path: w.path, headers: w.headers };
                }
                if (net === 'grpc') {
                    const g = p['grpc-opts'] || {};
                    return { type: 'grpc', service_name: g['grpc-service-name'] };
                }
                if (net === 'http') {
                    const h = p['http-opts'] || {};
                    return { type: 'http', method: h.method || 'GET', path: h.path, headers: h.headers };
                }
                if (net === 'h2') {
                    const h2 = p['h2-opts'] || {};
                    return { type: 'h2', path: h2.path, host: h2.host };
                }
                return undefined;
            })();
            return {
                tag: name,
                type: 'vless',
                server: p.server,
                server_port: parseInt(p.port),
                uuid: p.uuid,
                tcp_fast_open: typeof p['fast-open'] !== 'undefined' ? !!p['fast-open'] : false,
                tls,
                transport,
                network: transport?.type || 'tcp',
                flow: p.flow ?? undefined,
                udp: typeof p.udp !== 'undefined' ? !!p.udp : undefined,
                packet_encoding: p['packet-encoding'],
                alpn: toArray(p.alpn)
            };
        }
        case 'trojan': {
            const tlsEnabled = !!p.tls;
            const reality = p['reality-opts'];
            const tls = tlsEnabled
                ? {
                    enabled: true,
                    server_name: p.servername || p.sni,
                    insecure: !!p['skip-cert-verify'],
                    ...(reality
                        ? { reality: { enabled: true, public_key: reality['public-key'], short_id: reality['short-id'] } }
                        : {})
                }
                : { enabled: false };
            if (p['client-fingerprint']) {
                tls.utls = {
                    enabled: true,
                    fingerprint: p['client-fingerprint']
                };
            }
            const transport = (() => {
                const net = p.network;
                if (net === 'ws') {
                    const w = p['ws-opts'] || {};
                    return { type: 'ws', path: w.path, headers: w.headers };
                }
                if (net === 'grpc') {
                    const g = p['grpc-opts'] || {};
                    return { type: 'grpc', service_name: g['grpc-service-name'] };
                }
                if (net === 'http') {
                    const h = p['http-opts'] || {};
                    return { type: 'http', method: h.method || 'GET', path: h.path, headers: h.headers };
                }
                if (net === 'h2') {
                    const h2 = p['h2-opts'] || {};
                    return { type: 'h2', path: h2.path, host: h2.host };
                }
                return undefined;
            })();
            return {
                type: 'trojan',
                tag: name,
                server: p.server,
                server_port: parseInt(p.port),
                password: p.password,
                network: transport?.type || p.network || 'tcp',
                tcp_fast_open: typeof p['fast-open'] !== 'undefined' ? !!p['fast-open'] : false,
                tls,
                transport,
                flow: p.flow ?? undefined,
                alpn: toArray(p.alpn)
            };
        }
        case 'hysteria': {
            const isV1 = Boolean(p['auth-str'] || p.auth_str || p.protocol || p['recv-window']);
            if (isV1) {
                return {
                    tag: name,
                    type: 'hysteria',
                    server: p.server,
                    server_port: parseInt(p.port),
                    auth_str: p['auth-str'] || p.auth_str || p.auth,
                    up_mbps: p.up ?? p.up_mbps ?? 50,
                    down_mbps: p.down ?? p.down_mbps ?? 200,
                    obfs: p.obfs,
                    protocol: p.protocol,
                    tls: {
                        enabled: true,
                        server_name: p.sni,
                        alpn: toArray(p.alpn),
                        insecure: !!p['skip-cert-verify']
                    },
                    recv_window_conn: p['recv-window-conn'],
                    recv_window: p['recv-window'],
                    fast_open: typeof p['fast-open'] !== 'undefined' ? !!p['fast-open'] : undefined
                };
            }
            // Fall through when hysteria is used as an alias for hysteria2.
        }
        case 'hysteria2':
        case 'hy2': {
            const tls = {
                enabled: true,
                server_name: p.sni,
                insecure: !!p['skip-cert-verify']
            };
            const obfs = {};
            if (p.obfs) {
                obfs.type = p.obfs;
                obfs.password = p['obfs-password'];
            }
            const hopIntervalRaw = p['hop-interval'];
            const hopInterval = Number(hopIntervalRaw);
            return {
                tag: name,
                type: 'hysteria2',
                server: p.server,
                server_port: parseInt(p.port),
                password: p.password,
                tls,
                obfs: Object.keys(obfs).length > 0 ? obfs : undefined,
                auth: p.auth,
                recv_window_conn: p['recv-window-conn'],
                up: p.up,
                down: p.down,
                ports: p.mport || p.ports,
                hop_interval: Number.isNaN(hopInterval) ? hopIntervalRaw : hopInterval,
                alpn: toArray(p.alpn),
                fast_open: typeof p['fast-open'] !== 'undefined' ? !!p['fast-open'] : undefined
            };
        }
        case 'tuic': {
            return {
                tag: name,
                type: 'tuic',
                server: p.server,
                server_port: parseInt(p.port),
                uuid: p.uuid,
                password: p.password,
                congestion_control: p['congestion-controller'] || p.congestion_control,
                tls: {
                    enabled: true,
                    server_name: p.sni,
                    alpn: toArray(p.alpn),
                    insecure: !!p['skip-cert-verify']
                },
                flow: p.flow ?? undefined,
                udp_relay_mode: p['udp-relay-mode'],
                zero_rtt: typeof p['zero-rtt'] !== 'undefined' ? !!p['zero-rtt'] : undefined,
                reduce_rtt: typeof p['reduce-rtt'] !== 'undefined' ? !!p['reduce-rtt'] : undefined,
                fast_open: typeof p['fast-open'] !== 'undefined' ? !!p['fast-open'] : undefined,
                disable_sni: typeof p['disable-sni'] !== 'undefined' ? !!p['disable-sni'] : undefined
            };
        }
        case 'anytls': {
            const tls = {
                enabled: true,
                server_name: p.sni,
                insecure: !!p['skip-cert-verify'],
                alpn: toArray(p.alpn)
            };
            if (p['client-fingerprint']) {
                tls.utls = {
                    enabled: true,
                    fingerprint: p['client-fingerprint']
                };
            }
            return {
                tag: name,
                type: 'anytls',
                server: p.server,
                server_port: parseInt(p.port),
                password: p.password,
                udp: !!p.udp,
                'idle-session-check-interval': p['idle-session-check-interval'],
                'idle-session-timeout': p['idle-session-timeout'],
                'min-idle-session': p['min-idle-session'],
                tls
            };
        }
        case 'ssr': {
            return {
                tag: name,
                type: 'ssr',
                server: p.server,
                server_port: parseInt(p.port),
                method: p.cipher || p.method,
                password: p.password,
                protocol: p.protocol,
                protocol_param: p['protocol-param'] ?? p.protocol_param,
                obfs: p.obfs,
                obfs_param: p['obfs-param'] ?? p.obfs_param,
                udp: typeof p.udp !== 'undefined' ? !!p.udp : true
            };
        }
        case 'socks':
        case 'socks5': {
            const tlsEnabled = !!p.tls;
            return {
                tag: name,
                type: 'socks',
                version: '5',
                server: p.server,
                server_port: parseInt(p.port),
                ...(p.username !== undefined ? { username: p.username } : {}),
                ...(p.password !== undefined ? { password: p.password } : {}),
                ...(tlsEnabled ? {
                    tls: {
                        enabled: true,
                        server_name: p.sni || p.servername,
                        insecure: !!p['skip-cert-verify']
                    }
                } : {}),
                udp: typeof p.udp !== 'undefined' ? !!p.udp : true
            };
        }
        case 'http': {
            const tlsEnabled = !!p.tls;
            return {
                tag: name,
                type: 'http',
                server: p.server,
                server_port: parseInt(p.port),
                ...(p.username !== undefined ? { username: p.username } : {}),
                ...(p.password !== undefined ? { password: p.password } : {}),
                ...(p.headers ? { headers: p.headers } : {}),
                ...(tlsEnabled ? {
                    tls: {
                        enabled: true,
                        server_name: p.sni || p.servername,
                        insecure: !!p['skip-cert-verify']
                    }
                } : {})
            };
        }
        case 'wireguard': {
            const localAddress = [];
            if (p.ip) localAddress.push(String(p.ip).includes('/') ? p.ip : `${p.ip}/32`);
            if (p.ipv6) localAddress.push(String(p.ipv6).includes('/') ? p.ipv6 : `${p.ipv6}/128`);
            return {
                tag: name,
                type: 'wireguard',
                server: p.server,
                server_port: parseInt(p.port),
                private_key: p['private-key'] || p.private_key,
                peer_public_key: p['public-key'] || p.peer_public_key,
                ...(p['pre-shared-key'] || p.pre_shared_key ? { pre_shared_key: p['pre-shared-key'] || p.pre_shared_key } : {}),
                local_address: localAddress.length > 0 ? localAddress : (p.local_address || ['10.0.0.2/32']),
                ...(p.ip ? { ip: p.ip } : {}),
                ...(p.ipv6 ? { ipv6: p.ipv6 } : {}),
                ...(p.mtu !== undefined ? { mtu: p.mtu } : {}),
                ...(p.reserved !== undefined ? { reserved: p.reserved } : {}),
                ...(p['remote-dns-resolve'] !== undefined ? { remote_dns_resolve: p['remote-dns-resolve'] } : {}),
                ...(p.dns ? { dns: toArray(p.dns) } : {}),
                udp: typeof p.udp !== 'undefined' ? !!p.udp : true
            };
        }
        case 'snell': {
            return {
                tag: name,
                type: 'snell',
                server: p.server,
                server_port: parseInt(p.port),
                psk: p.psk,
                ...(p.version !== undefined ? { version: p.version } : {}),
                ...(p['obfs-opts'] ? { obfs_opts: p['obfs-opts'] } : {}),
                udp: typeof p.udp !== 'undefined' ? !!p.udp : undefined
            };
        }
        default:
            return null;
    }
}
