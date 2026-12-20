import yaml from 'js-yaml';
import { CLASH_CONFIG, generateRules, generateClashRuleSets, getOutbounds, PREDEFINED_RULE_SETS, DIRECT_DEFAULT_RULES } from '../config/index.js';
import { BaseConfigBuilder } from './BaseConfigBuilder.js';
import { deepCopy, groupProxiesByCountry, buildCountryNameFilter } from '../utils.js';
import { buildClashEchOpts, buildClashXhttpOpts } from '../parsers/protocols/vlessXhttp.js';
import { addProxyWithDedup, isSameProxyEndpoint } from './helpers/proxyHelpers.js';
import { buildSelectorMembers, buildNodeSelectMembers, buildCustomRuleMembers, uniqueNames } from './helpers/groupBuilder.js';
import { emitClashRules, sanitizeClashProxyGroups } from './helpers/clashConfigUtils.js';
import { normalizeGroupName, findGroupIndexByName } from './helpers/groupNameUtils.js';
import { InvalidConfigError } from '../services/errors.js';

/**
 * Check if the client supports MRS (Meta Rule Set) format
 * MRS is a binary format supported by Clash Meta/mihomo
 * Legacy Clash clients need YAML format instead
 * @param {string} userAgent - Client User-Agent string
 * @returns {boolean} - True if client supports MRS format
 */
function supportsMrsFormat(userAgent) {
    if (!userAgent) return true; // Default to mrs for unknown clients
    const ua = userAgent.toLowerCase();
    
    // Clients confirmed to support MRS format (Clash Meta/mihomo based)
    if (ua.includes('mihomo') || 
        ua.includes('meta') ||           // clash.meta, clashx meta, meta-for-android, etc.
        ua.includes('clash-verge') ||
        ua.includes('stash') ||
        ua.includes('verge')) {
        return true;
    }
    
    // Legacy clients that don't support MRS format
    if (ua.includes('merlin') ||
        ua.includes('clashforwindows') ||
        ua.includes('clashforandroid') ||
        ua.includes('clash/')) {         // 老版本Clash核心 (Clash/v1.x.x)
        return false;
    }
    
    // Default: use mrs for unknown clients (most modern clients support it)
    return true;
}

function getClashUdpValue(proxy, defaultEnabled = true) {
    if (typeof proxy?.udp !== 'undefined') {
        return proxy.udp;
    }
    return defaultEnabled;
}

export class ClashConfigBuilder extends BaseConfigBuilder {
    constructor(inputString, selectedRules, customRules, baseConfig, lang, userAgent, groupByCountry = false, enableClashUI = false, externalController, externalUiDownloadUrl, includeAutoSelect = true, expandProviders = false) {
        if (!baseConfig) {
            baseConfig = CLASH_CONFIG;
        }
        super(inputString, baseConfig, lang, userAgent, groupByCountry, includeAutoSelect, expandProviders);
        this.selectedRules = selectedRules;
        this.customRules = customRules;
        this.countryGroupNames = [];
        this.manualGroupName = null;
        this.enableClashUI = enableClashUI;
        this.externalController = externalController;
        this.externalUiDownloadUrl = externalUiDownloadUrl;
        this.clashKernel = 'meta';
        this.skippedLegacyProtocols = [];
    }

    setClashKernel(kernel = 'meta') {
        const norm = String(kernel || '').trim().toLowerCase();
        this.clashKernel = (norm === 'legacy' || norm === 'premium' || norm === 'clash-legacy') ? 'legacy' : 'meta';
        return this;
    }

    /**
     * Check if subscription format is compatible for use as Clash proxy-provider
     * @param {'clash'|'singbox'|'unknown'} format - Detected subscription format
     * @returns {boolean} - True if format is Clash YAML
     */
    isCompatibleProviderFormat(format) {
        if (this.clashKernel === 'legacy') return false;
        return format === 'clash';
    }

    supportsDirectProviderPassthrough() {
        return true;
    }

    /**
     * Generate proxy-providers configuration from collected URLs, mapping any
     * per-source directives (`@ua`, `@headers`, `@include`, `@exclude`, `@prefix`, `@suffix`)
     * directly to native Mihomo / Clash Meta provider fields.
     * @returns {object} - proxy-providers object
     */
    generateProxyProviders() {
        const providers = {};
        const existingProviders = this.getExistingProviderNames();
        this.getAutoProviderDescriptors(existingProviders).forEach(({ name, url }) => {
            const directives = this.providerDirectivesByUrl?.get(url) || null;
            const entry = {
                type: 'http',
                url: url,
                path: `./proxy_providers/${name}.yaml`,
                interval: 3600,
                'health-check': {
                    enable: true,
                    url: 'https://www.gstatic.com/generate_204',
                    interval: 300,
                    timeout: 5000,
                    lazy: true
                }
            };

            if (directives) {
                const headerObj = {};
                if (directives.ua && directives.ua.toLowerCase() !== 'auto-retry') {
                    headerObj['User-Agent'] = [directives.ua];
                }
                if (directives.headers && typeof directives.headers === 'object') {
                    for (const [hk, hv] of Object.entries(directives.headers)) {
                        if (hk && hv) headerObj[hk] = [String(hv)];
                    }
                }
                if (Object.keys(headerObj).length > 0) {
                    entry.header = headerObj;
                }
                if (directives.include) {
                    entry.filter = directives.include;
                }
                if (directives.exclude) {
                    entry['exclude-filter'] = directives.exclude;
                }
                if (directives.prefix || directives.suffix || directives.dialer) {
                    entry.override = {
                        ...(directives.prefix ? { 'additional-prefix': directives.prefix } : {}),
                        ...(directives.suffix ? { 'additional-suffix': directives.suffix } : {}),
                        ...(directives.dialer ? { 'dialer-proxy': directives.dialer } : {})
                    };
                }
            }

            providers[name] = entry;
        });
        return providers;
    }

    /**
     * Get list of provider names
     * @returns {string[]} - Array of provider names
     */
    getProviderNames() {
        return this.getAutoProviderDescriptors(this.getExistingProviderNames()).map(provider => provider.name);
    }

    getExistingProviderNames() {
        return this.config?.['proxy-providers'] && typeof this.config['proxy-providers'] === 'object'
            ? Object.keys(this.config['proxy-providers'])
            : [];
    }

    /**
     * Get all provider names (user-defined + auto-generated)
     * @returns {string[]} - Array of provider names
     */
    getAllProviderNames() {
        const existingProviders = this.getExistingProviderNames();
        const autoProviders = this.getProviderNames();
        return [...new Set([...existingProviders, ...autoProviders])];
    }

    getProxies() {
        return this.config.proxies || [];
    }

    getProxyName(proxy) {
        return proxy.name;
    }

    convertProxy(proxy) {
        if (this.clashKernel === 'legacy' && proxy && typeof proxy === 'object') {
            const legacyUnsupported = new Set(['vless', 'hysteria', 'hysteria2', 'tuic', 'anytls', 'mieru', 'sudoku', 'masque', 'ssh']);
            const hasModernTransport = proxy.transport?.type === 'xhttp' || proxy.transport?.type === 'splithttp';
            if (legacyUnsupported.has(proxy.type) || proxy.tls?.reality?.enabled || hasModernTransport) {
                const label = proxy.tls?.reality?.enabled
                    ? `${proxy.type}+reality`
                    : (hasModernTransport ? `${proxy.type}+xhttp` : proxy.type);
                this.skippedLegacyProtocols.push(`${proxy.tag} (${label})`);
                return null;
            }
        }
        const converted = this.convertProxyCore(proxy);
        if (!converted || typeof converted !== 'object') return converted;
        const dialer = String(proxy?.['dialer-proxy'] || proxy?.detour || converted['dialer-proxy'] || '').trim();
        if (dialer && dialer !== converted.name && this.clashKernel !== 'legacy') {
            converted['dialer-proxy'] = dialer;
        }
        return converted;
    }

    convertProxyCore(proxy) {
        switch (proxy.type) {
            case 'shadowsocks':
                return {
                    name: proxy.tag,
                    type: 'ss',
                    server: proxy.server,
                    port: proxy.server_port,
                    cipher: proxy.method,
                    password: proxy.password,
                    udp: getClashUdpValue(proxy),
                    ...(proxy.plugin ? { plugin: proxy.plugin } : {}),
                    ...(proxy.plugin_opts ? { 'plugin-opts': proxy.plugin_opts } : {})
                };
            case 'vmess':
                return {
                    name: proxy.tag,
                    type: proxy.type,
                    server: proxy.server,
                    port: proxy.server_port,
                    uuid: proxy.uuid,
                    alterId: proxy.alter_id ?? 0,
                    cipher: proxy.security,
                    tls: proxy.tls?.enabled || false,
                    ...(proxy.tls?.utls?.fingerprint ? { 'client-fingerprint': proxy.tls.utls.fingerprint } : {}),
                    servername: proxy.tls?.server_name || '',
                    'skip-cert-verify': !!proxy.tls?.insecure,
                    network: proxy.transport?.type === 'httpupgrade' ? 'ws' : (proxy.transport?.type || proxy.network || 'tcp'),
                    'ws-opts': proxy.transport?.type === 'ws'
                        ? {
                            path: proxy.transport.path,
                            headers: proxy.transport.headers
                        }
                        : (proxy.transport?.type === 'httpupgrade'
                            ? {
                                path: proxy.transport.path,
                                ...(proxy.transport.host ? { headers: { Host: proxy.transport.host } } : (proxy.transport.headers ? { headers: proxy.transport.headers } : {})),
                                'v2ray-http-upgrade': true
                            }
                            : undefined),
                    'http-opts': proxy.transport?.type === 'http'
                        ? (() => {
                            const opts = {
                                method: proxy.transport.method || 'GET',
                                path: Array.isArray(proxy.transport.path) ? proxy.transport.path : [proxy.transport.path || '/'],
                            };
                            if (proxy.transport.headers && Object.keys(proxy.transport.headers).length > 0) {
                                opts.headers = proxy.transport.headers;
                            }
                            return opts;
                        })()
                        : undefined,
                    'grpc-opts': proxy.transport?.type === 'grpc'
                        ? {
                            'grpc-service-name': proxy.transport.service_name
                        }
                        : undefined,
                    'h2-opts': proxy.transport?.type === 'h2'
                        ? {
                            path: proxy.transport.path,
                            host: proxy.transport.host
                        }
                        : undefined,
                    udp: getClashUdpValue(proxy)
                };
            case 'vless': {
                const rawNet = proxy.transport?.type === 'splithttp' ? 'xhttp' : (proxy.transport?.type || 'tcp');
                const network = rawNet === 'httpupgrade' ? 'ws' : rawNet;
                const alpn = proxy.alpn ?? proxy.tls?.alpn;
                const echOpts = proxy.tls?.ech?.enabled ? buildClashEchOpts(proxy.tls.ech) : undefined;
                return {
                    name: proxy.tag,
                    type: proxy.type,
                    server: proxy.server,
                    port: proxy.server_port,
                    uuid: proxy.uuid,
                    cipher: proxy.security,
                    ...(proxy.encryption && proxy.encryption !== 'none' ? { encryption: proxy.encryption } : {}),
                    tls: proxy.tls?.enabled || false,
                    'client-fingerprint': proxy.tls?.utls?.fingerprint,
                    servername: proxy.tls?.server_name || '',
                    network,
                    'ws-opts': rawNet === 'ws'
                        ? {
                            path: proxy.transport.path,
                            headers: proxy.transport.headers
                        }
                        : (rawNet === 'httpupgrade'
                            ? {
                                path: proxy.transport.path,
                                ...(proxy.transport.host ? { headers: { Host: proxy.transport.host } } : (proxy.transport.headers ? { headers: proxy.transport.headers } : {})),
                                'v2ray-http-upgrade': true
                            }
                            : undefined),
                    'http-opts': rawNet === 'http'
                        ? {
                            method: proxy.transport.method || 'GET',
                            path: Array.isArray(proxy.transport.path) ? proxy.transport.path : [proxy.transport.path || '/'],
                            ...(proxy.transport.headers && Object.keys(proxy.transport.headers).length > 0 ? { headers: proxy.transport.headers } : {})
                        }
                        : undefined,
                    'h2-opts': rawNet === 'h2'
                        ? {
                            path: proxy.transport.path,
                            host: proxy.transport.host
                        }
                        : undefined,
                    'xhttp-opts': rawNet === 'xhttp' ? buildClashXhttpOpts({ ...proxy.transport, type: 'xhttp' }) : undefined,
                    'reality-opts': proxy.tls?.reality?.enabled ? {
                        'public-key': proxy.tls.reality.public_key,
                        ...(proxy.tls.reality.short_id !== undefined ? { 'short-id': proxy.tls.reality.short_id } : {}),
                        ...(proxy.tls.reality.spider_x ? { 'spider-x': proxy.tls.reality.spider_x } : {}),
                        ...(proxy.tls.reality.mldsa65_verify ? { 'mldsa65-verify': proxy.tls.reality.mldsa65_verify } : {})
                    } : undefined,
                    ...(echOpts ? { 'ech-opts': echOpts } : {}),
                    'grpc-opts': rawNet === 'grpc' ? {
                        'grpc-service-name': proxy.transport.service_name,
                    } : undefined,
                    tfo: proxy.tcp_fast_open,
                    'skip-cert-verify': !!proxy.tls?.insecure,
                    udp: getClashUdpValue(proxy),
                    ...(alpn ? { alpn } : {}),
                    ...(proxy.packet_encoding ? { 'packet-encoding': proxy.packet_encoding } : {}),
                    'flow': proxy.flow ?? undefined,
                };
            }
            case 'hysteria2':
                return {
                    name: proxy.tag,
                    type: proxy.type,
                    server: proxy.server,
                    port: proxy.server_port,
                    ...(proxy.ports ? { ports: proxy.ports } : {}),
                    obfs: proxy.obfs?.type,
                    'obfs-password': proxy.obfs?.password,
                    password: proxy.password,
                    auth: proxy.auth,
                    up: proxy.up,
                    down: proxy.down,
                    'recv-window-conn': proxy.recv_window_conn,
                    sni: proxy.tls?.server_name || '',
                    'skip-cert-verify': !!proxy.tls?.insecure,
                    ...(proxy.hop_interval !== undefined ? { 'hop-interval': proxy.hop_interval } : {}),
                    ...(proxy.alpn ? { alpn: proxy.alpn } : {}),
                    ...(proxy.fast_open !== undefined ? { 'fast-open': proxy.fast_open } : {}),
                };
            case 'trojan': {
                const rawNet = proxy.transport?.type === 'splithttp' ? 'xhttp' : (proxy.transport?.type || 'tcp');
                const network = rawNet === 'httpupgrade' ? 'ws' : rawNet;
                const alpn = proxy.alpn ?? proxy.tls?.alpn;
                const echOpts = this.clashKernel !== 'legacy' && proxy.tls?.ech?.enabled ? buildClashEchOpts(proxy.tls.ech) : undefined;
                return {
                    name: proxy.tag,
                    type: proxy.type,
                    server: proxy.server,
                    port: proxy.server_port,
                    password: proxy.password,
                    cipher: proxy.security,
                    tls: proxy.tls?.enabled || false,
                    'client-fingerprint': proxy.tls?.utls?.fingerprint,
                    sni: proxy.tls?.server_name || '',
                    network,
                    'ws-opts': rawNet === 'ws'
                        ? {
                            path: proxy.transport.path,
                            headers: proxy.transport.headers
                        }
                        : (rawNet === 'httpupgrade'
                            ? {
                                path: proxy.transport.path,
                                ...(proxy.transport.host ? { headers: { Host: proxy.transport.host } } : (proxy.transport.headers ? { headers: proxy.transport.headers } : {})),
                                'v2ray-http-upgrade': true
                            }
                            : undefined),
                    'xhttp-opts': rawNet === 'xhttp' ? buildClashXhttpOpts({ ...proxy.transport, type: 'xhttp' }) : undefined,
                    'reality-opts': proxy.tls?.reality?.enabled ? {
                        'public-key': proxy.tls.reality.public_key,
                        ...(proxy.tls.reality.short_id !== undefined ? { 'short-id': proxy.tls.reality.short_id } : {}),
                        ...(proxy.tls.reality.spider_x ? { 'spider-x': proxy.tls.reality.spider_x } : {}),
                        ...(proxy.tls.reality.mldsa65_verify ? { 'mldsa65-verify': proxy.tls.reality.mldsa65_verify } : {})
                    } : undefined,
                    ...(echOpts ? { 'ech-opts': echOpts } : {}),
                    'grpc-opts': rawNet === 'grpc' ? {
                        'grpc-service-name': proxy.transport.service_name,
                    } : undefined,
                    tfo: proxy.tcp_fast_open,
                    'skip-cert-verify': !!proxy.tls?.insecure,
                    ...(alpn ? { alpn } : {}),
                    'flow': proxy.flow ?? undefined,
                    udp: getClashUdpValue(proxy),
                };
            }
            case 'tuic':
                return {
                    name: proxy.tag,
                    type: proxy.type,
                    server: proxy.server,
                    port: proxy.server_port,
                    uuid: proxy.uuid,
                    password: proxy.password,
                    'congestion-controller': proxy.congestion_control,
                    'skip-cert-verify': !!proxy.tls?.insecure,
                    ...(proxy.disable_sni !== undefined ? { 'disable-sni': proxy.disable_sni } : {}),
                    ...(proxy.tls?.alpn ? { alpn: proxy.tls.alpn } : {}),
                    'sni': proxy.tls?.server_name,
                    'udp-relay-mode': proxy.udp_relay_mode || 'native',
                    ...(proxy.zero_rtt !== undefined ? { 'zero-rtt': proxy.zero_rtt } : {}),
                    ...(proxy.reduce_rtt !== undefined ? { 'reduce-rtt': proxy.reduce_rtt } : {}),
                    ...(proxy.fast_open !== undefined ? { 'fast-open': proxy.fast_open } : {}),
                };
            case 'anytls': {
                const idleSessionCheckInterval = proxy['idle-session-check-interval'] ?? proxy.idle_session_check_interval;
                const idleSessionTimeout = proxy['idle-session-timeout'] ?? proxy.idle_session_timeout;
                const minIdleSession = proxy['min-idle-session'] ?? proxy.min_idle_session;
                return {
                    name: proxy.tag,
                    type: 'anytls',
                    server: proxy.server,
                    port: proxy.server_port,
                    password: proxy.password,
                    udp: getClashUdpValue(proxy),
                    ...(proxy.tls?.utls?.fingerprint ? { 'client-fingerprint': proxy.tls.utls.fingerprint } : {}),
                    ...(proxy.tls?.server_name ? { sni: proxy.tls.server_name } : {}),
                    ...(proxy.tls?.insecure !== undefined ? { 'skip-cert-verify': !!proxy.tls.insecure } : {}),
                    ...(proxy.tls?.alpn ? { alpn: proxy.tls.alpn } : {}),
                    ...(idleSessionCheckInterval !== undefined ? { 'idle-session-check-interval': idleSessionCheckInterval } : {}),
                    ...(idleSessionTimeout !== undefined ? { 'idle-session-timeout': idleSessionTimeout } : {}),
                    ...(minIdleSession !== undefined ? { 'min-idle-session': minIdleSession } : {}),
                };
            }
            case 'ssr':
                return {
                    name: proxy.tag,
                    type: 'ssr',
                    server: proxy.server,
                    port: proxy.server_port,
                    cipher: proxy.method,
                    password: proxy.password,
                    obfs: proxy.obfs,
                    protocol: proxy.protocol,
                    ...(proxy.obfs_param ? { 'obfs-param': proxy.obfs_param } : {}),
                    ...(proxy.protocol_param ? { 'protocol-param': proxy.protocol_param } : {}),
                    udp: getClashUdpValue(proxy)
                };
            case 'socks':
            case 'socks5':
                return {
                    name: proxy.tag,
                    type: 'socks5',
                    server: proxy.server,
                    port: proxy.server_port,
                    ...(proxy.username !== undefined && proxy.username !== '' ? { username: proxy.username } : {}),
                    ...(proxy.password !== undefined && proxy.password !== '' ? { password: proxy.password } : {}),
                    ...(proxy.tls?.enabled ? {
                        tls: true,
                        ...(proxy.tls.server_name ? { sni: proxy.tls.server_name } : {}),
                        'skip-cert-verify': !!proxy.tls.insecure
                    } : {}),
                    udp: getClashUdpValue(proxy)
                };
            case 'http':
                return {
                    name: proxy.tag,
                    type: 'http',
                    server: proxy.server,
                    port: proxy.server_port,
                    ...(proxy.username !== undefined && proxy.username !== '' ? { username: proxy.username } : {}),
                    ...(proxy.password !== undefined && proxy.password !== '' ? { password: proxy.password } : {}),
                    ...(proxy.headers ? { headers: proxy.headers } : {}),
                    ...(proxy.tls?.enabled ? {
                        tls: true,
                        ...(proxy.tls.server_name ? { sni: proxy.tls.server_name } : {}),
                        'skip-cert-verify': !!proxy.tls.insecure
                    } : {})
                };
            case 'wireguard': {
                const ipv4 = proxy.ip || (Array.isArray(proxy.local_address)
                    ? proxy.local_address.find(a => !String(a).includes(':'))?.split('/')[0]
                    : undefined);
                const ipv6 = proxy.ipv6 || (Array.isArray(proxy.local_address)
                    ? proxy.local_address.find(a => String(a).includes(':'))?.split('/')[0]
                    : undefined);
                return {
                    name: proxy.tag,
                    type: 'wireguard',
                    server: proxy.server,
                    port: proxy.server_port,
                    'private-key': proxy.private_key,
                    'public-key': proxy.peer_public_key,
                    ...(proxy.pre_shared_key ? { 'pre-shared-key': proxy.pre_shared_key } : {}),
                    ...(ipv4 ? { ip: ipv4 } : {}),
                    ...(ipv6 ? { ipv6 } : {}),
                    ...(proxy.mtu !== undefined ? { mtu: proxy.mtu } : {}),
                    ...(proxy.reserved !== undefined ? { reserved: proxy.reserved } : {}),
                    ...(proxy.remote_dns_resolve !== undefined ? { 'remote-dns-resolve': proxy.remote_dns_resolve } : { 'remote-dns-resolve': true }),
                    ...(proxy.dns ? { dns: proxy.dns } : {}),
                    udp: getClashUdpValue(proxy)
                };
            }
            case 'hysteria':
                return {
                    name: proxy.tag,
                    type: 'hysteria',
                    server: proxy.server,
                    port: proxy.server_port,
                    ...(proxy.auth_str ? { 'auth-str': proxy.auth_str } : {}),
                    up: proxy.up_mbps ?? proxy.up ?? 50,
                    down: proxy.down_mbps ?? proxy.down ?? 200,
                    ...(proxy.obfs ? { obfs: proxy.obfs } : {}),
                    ...(proxy.protocol ? { protocol: proxy.protocol } : {}),
                    ...(proxy.tls?.server_name ? { sni: proxy.tls.server_name } : {}),
                    ...(proxy.tls?.alpn ? { alpn: proxy.tls.alpn } : {}),
                    'skip-cert-verify': !!proxy.tls?.insecure,
                    ...(proxy.fast_open !== undefined ? { 'fast-open': proxy.fast_open } : {}),
                    ...(proxy.recv_window_conn !== undefined ? { 'recv-window-conn': proxy.recv_window_conn } : {}),
                    ...(proxy.recv_window !== undefined ? { 'recv-window': proxy.recv_window } : {})
                };
            case 'snell':
                return {
                    name: proxy.tag,
                    type: 'snell',
                    server: proxy.server,
                    port: proxy.server_port,
                    psk: proxy.psk,
                    ...(proxy.version !== undefined ? { version: proxy.version } : {}),
                    ...(proxy.obfs_opts ? { 'obfs-opts': proxy.obfs_opts } : {}),
                    ...(proxy.tfo !== undefined ? { tfo: proxy.tfo } : {}),
                    ...(proxy.mptcp !== undefined ? { mptcp: proxy.mptcp } : {}),
                    ...(proxy.reuse !== undefined ? { reuse: proxy.reuse } : {}),
                    ...(proxy.udp !== undefined ? { udp: proxy.udp } : {})
                };
            case 'mieru':
            case 'sudoku':
            case 'masque': {
                if (proxy.raw_clash && typeof proxy.raw_clash === 'object') {
                    const out = { ...deepCopy(proxy.raw_clash), name: proxy.tag, type: proxy.type, server: proxy.server, port: proxy.server_port };
                    delete out.tag;
                    return out;
                }
                const { tag, server_port, raw_clash: _rc, ...rest } = proxy;
                return { ...rest, name: tag, port: server_port };
            }
            default:
                return proxy; // Return as-is if no specific conversion is defined
        }
    }

    addProxyToConfig(proxy) {
        this.config.proxies = this.config.proxies || [];
        addProxyWithDedup(this.config.proxies, proxy, {
            getName: (item) => item?.name,
            setName: (item, name) => {
                if (item) item.name = name;
            },
            isSame: isSameProxyEndpoint,
            dedupe: this.filterOptions?.dedupe !== false
        });
    }

    hasProxyGroup(name) {
        const target = normalizeGroupName(name);
        return (this.config['proxy-groups'] || []).some(group => group && normalizeGroupName(group.name) === target);
    }

    hasSelectableSources(proxyList = []) {
        return uniqueNames(proxyList).length > 0 || this.getAllProviderNames().length > 0;
    }

    shouldIncludeAutoSelectGroup(proxyList = []) {
        return this.includeAutoSelect && this.hasSelectableSources(proxyList);
    }

    addAutoSelectGroup(proxyList) {
        if (!this.includeAutoSelect) return;
        this.config['proxy-groups'] = this.config['proxy-groups'] || [];
        const autoName = this.t('outboundNames.Auto Select');
        if (this.hasProxyGroup(autoName)) return;
        const providerNames = this.getAllProviderNames();
        if (uniqueNames(proxyList).length === 0 && providerNames.length === 0) return;

        const group = {
            name: autoName,
            type: 'url-test',
            proxies: deepCopy(uniqueNames(proxyList)),
            url: 'https://www.gstatic.com/generate_204',
            interval: 300,
            lazy: false
        };

        if (providerNames.length > 0) {
            group.use = providerNames;
        }

        this.config['proxy-groups'].push(group);
    }

    addNodeSelectGroup(proxyList) {
        this.config['proxy-groups'] = this.config['proxy-groups'] || [];
        const nodeName = this.t('outboundNames.Node Select');
        if (this.hasProxyGroup(nodeName)) return;
        const list = buildNodeSelectMembers({
            proxyList,
            translator: this.t,
            groupByCountry: this.groupByCountry,
            manualGroupName: this.manualGroupName,
            countryGroupNames: this.countryGroupNames,
            includeAutoSelect: this.shouldIncludeAutoSelectGroup(proxyList)
        });

        const group = {
            type: "select",
            name: nodeName,
            proxies: list
        };

        // Add 'use' field if we have proxy-providers
        const providerNames = this.getAllProviderNames();
        if (providerNames.length > 0) {
            group.use = providerNames;
        }

        this.config['proxy-groups'].unshift(group);
    }

    buildSelectGroupMembers(proxyList = []) {
        return buildSelectorMembers({
            proxyList,
            translator: this.t,
            groupByCountry: this.groupByCountry,
            manualGroupName: this.manualGroupName,
            countryGroupNames: this.countryGroupNames,
            includeAutoSelect: this.shouldIncludeAutoSelectGroup(proxyList)
        });
    }

    addOutboundGroups(outbounds, proxyList) {
        outbounds.forEach(outbound => {
            if (outbound !== this.t('outboundNames.Node Select')) {
                const name = this.t(`outboundNames.${outbound}`);
                if (!this.hasProxyGroup(name)) {
                    let proxies = this.buildSelectGroupMembers(proxyList);
                    // For rules that should default to DIRECT, move DIRECT to the front
                    if (DIRECT_DEFAULT_RULES.has(outbound)) {
                        proxies = ['DIRECT', ...proxies.filter(p => p !== 'DIRECT')];
                    }
                    const group = {
                        type: "select",
                        name,
                        proxies
                    };
                    // Add 'use' field if we have proxy-providers
                    const providerNames = this.getAllProviderNames();
                    if (providerNames.length > 0) {
                        group.use = providerNames;
                    }
                    this.config['proxy-groups'].push(group);
                }
            }
        });
    }

    addCustomRuleGroups(proxyList) {
        if (Array.isArray(this.customRules)) {
            this.customRules.forEach(rule => {
                const name = this.t(`outboundNames.${rule.name}`);
                if (!this.hasProxyGroup(name)) {
                    const proxies = buildCustomRuleMembers({
                        proxyList,
                        translator: this.t,
                        manualGroupName: this.manualGroupName,
                        includeAutoSelect: this.shouldIncludeAutoSelectGroup(proxyList)
                    });
                    const group = {
                        type: "select",
                        name,
                        proxies
                    };
                    // Add 'use' field if we have proxy-providers
                    const providerNames = this.getAllProviderNames();
                    if (providerNames.length > 0) {
                        group.use = providerNames;
                    }
                    this.config['proxy-groups'].push(group);
                }
            });
        }
    }

    addFallBackGroup(proxyList) {
        const name = this.t('outboundNames.Fall Back');
        if (this.hasProxyGroup(name)) return;
        const proxies = this.buildSelectGroupMembers(proxyList);
        const group = {
            type: "select",
            name,
            proxies
        };
        // Add 'use' field if we have proxy-providers
        const providerNames = this.getAllProviderNames();
        if (providerNames.length > 0) {
            group.use = providerNames;
        }
        this.config['proxy-groups'].push(group);
    }

    addCountryGroups() {
        const proxies = this.getProxies();
        const countryGroups = groupProxiesByCountry(proxies, {
            getName: proxy => this.getProxyName(proxy)
        });

        // Provider mode leaves no inline proxies, but mihomo can filter provider
        // members per group (`use` + `filter`), so enumerate countries from the
        // names collected at fetch time and reference the providers instead.
        const providerNames = this.getAllProviderNames();
        if (providerNames.length > 0 && this.providerNodeNames.length > 0) {
            const providerCountryGroups = groupProxiesByCountry(this.providerNodeNames, {
                getName: name => name
            });
            Object.keys(providerCountryGroups).forEach(country => {
                if (!countryGroups[country]) {
                    countryGroups[country] = { ...providerCountryGroups[country], proxies: [] };
                }
            });
        }

        const existingNames = new Set((this.config['proxy-groups'] || []).map(g => normalizeGroupName(g?.name)).filter(Boolean));

        const manualProxyNames = proxies.map(p => p?.name).filter(Boolean);
        const manualGroupName = manualProxyNames.length > 0 ? this.t('outboundNames.Manual Switch') : null;
        if (manualGroupName) {
            const manualNorm = normalizeGroupName(manualGroupName);
            if (!existingNames.has(manualNorm)) {
                const group = {
                    name: manualGroupName,
                    type: 'select',
                    proxies: manualProxyNames
                };
                // Add 'use' field if we have proxy-providers
                const providerNames = this.getAllProviderNames();
                if (providerNames.length > 0) {
                    group.use = providerNames;
                }
                this.config['proxy-groups'].push(group);
                existingNames.add(manualNorm);
            }
        }

        const countries = Object.keys(countryGroups).sort((a, b) => a.localeCompare(b));
        const countryGroupNames = [];

        countries.forEach(country => {
            const { emoji, name, aliases, proxies } = countryGroups[country];
            const groupName = `${emoji} ${name}`;
            const norm = normalizeGroupName(groupName);
            if (!existingNames.has(norm)) {
                const group = {
                    name: groupName,
                    type: 'url-test',
                    proxies: proxies,
                    url: 'https://www.gstatic.com/generate_204',
                    interval: 300,
                    lazy: false
                };
                // Add 'use' field if we have proxy-providers, narrowed to this
                // country so provider members don't leak into every group
                if (providerNames.length > 0) {
                    group.use = providerNames;
                    const filter = buildCountryNameFilter({ emoji, aliases });
                    if (filter) {
                        group.filter = filter;
                    }
                }
                this.config['proxy-groups'].push(group);
                existingNames.add(norm);
            }
            countryGroupNames.push(groupName);
        });

        const nodeSelectGroup = this.config['proxy-groups'].find(g => g && g.name === this.t('outboundNames.Node Select'));
        if (nodeSelectGroup && Array.isArray(nodeSelectGroup.proxies)) {
            const rebuilt = buildNodeSelectMembers({
                proxyList: [],
                translator: this.t,
                groupByCountry: true,
                manualGroupName,
                countryGroupNames,
                includeAutoSelect: this.shouldIncludeAutoSelectGroup(this.getProxyList())
            });
            nodeSelectGroup.proxies = rebuilt;
        }
        this.countryGroupNames = countryGroupNames;
        this.manualGroupName = manualGroupName;
    }

    /**
     * Merge user-defined proxy groups with system-generated ones
     * Handles same-name groups by merging proxies/use fields and preserving user settings
     * @param {Array} userGroups - User-defined proxy groups from input config
     */
    mergeUserProxyGroups(userGroups) {
        if (!Array.isArray(userGroups)) return;

        const proxyList = this.getProxyList();
        const allProviderNames = new Set(this.getAllProviderNames());

        // Build valid reference set (proxies, groups, special names)
        const groupNames = new Set(
            (this.config['proxy-groups'] || [])
                .map(g => normalizeGroupName(g?.name))
                .filter(Boolean)
        );
        const validRefs = new Set(['DIRECT', 'REJECT']);
        proxyList.forEach(n => validRefs.add(n));
        groupNames.forEach(n => validRefs.add(n));

        userGroups.forEach(userGroup => {
            if (!userGroup?.name) return;

            const existingIndex = findGroupIndexByName(
                this.config['proxy-groups'],
                userGroup.name
            );

            if (existingIndex >= 0) {
                // Merge with existing system group
                const existing = this.config['proxy-groups'][existingIndex];

                // Merge 'use' field (provider references)
                if (Array.isArray(userGroup.use) && userGroup.use.length > 0) {
                    const validUserProviders = userGroup.use.filter(p => allProviderNames.has(p));
                    existing.use = [...new Set([
                        ...(existing.use || []),
                        ...validUserProviders
                    ])];
                }

                // Merge 'proxies' field - validate references first
                if (Array.isArray(userGroup.proxies)) {
                    const validUserProxies = userGroup.proxies.filter(p => validRefs.has(p));
                    existing.proxies = [...new Set([
                        ...(existing.proxies || []),
                        ...validUserProxies
                    ])];
                }

                // Preserve user's custom settings (url, interval)
                if (userGroup.url) existing.url = userGroup.url;
                if (typeof userGroup.interval === 'number') existing.interval = userGroup.interval;
                if (typeof userGroup.lazy === 'boolean') existing.lazy = userGroup.lazy;
            } else {
                // New user-defined group - validate and add
                const newGroup = { ...userGroup };

                // Validate proxies references
                if (Array.isArray(newGroup.proxies)) {
                    newGroup.proxies = newGroup.proxies.filter(p => validRefs.has(p));
                }

                // Validate use (provider) references
                if (Array.isArray(newGroup.use)) {
                    newGroup.use = newGroup.use.filter(p => allProviderNames.has(p));
                }

                if ((newGroup.proxies?.length > 0) || (newGroup.use?.length > 0) || newGroup.type) {
                    this.config['proxy-groups'].push(newGroup);
                }
            }
        });
    }

    /**
     * Reject invalid proxy groups before final output.
     * Why: empty groups make Clash reject the whole config, so we should fail fast
     * instead of masking the upstream merge/parsing problem.
     */
    validateProxyGroups() {
        (this.config['proxy-groups'] || []).forEach(group => {
            const requiresMembers = group?.type === 'url-test' || group?.type === 'fallback';
            if (!requiresMembers) {
                return;
            }

            const hasProxyRefs = Array.isArray(group.proxies) && group.proxies.length > 0;
            const hasProviderRefs = Array.isArray(group.use) && group.use.length > 0;
            if (hasProxyRefs || hasProviderRefs) {
                return;
            }

            const groupName = group?.name || '(unnamed group)';
            throw new InvalidConfigError(
                `Invalid proxy group "${groupName}": type "${group.type}" requires at least one proxy or provider reference`
            );
        });
    }

    // 生成规则
    generateRules() {
        return generateRules(this.selectedRules, this.customRules);
    }

    formatConfig() {
        const rules = this.generateRules();
        const useMrs = this.clashKernel === 'legacy' ? false : supportsMrsFormat(this.userAgent);
        const { site_rule_providers, ip_rule_providers } = generateClashRuleSets(this.selectedRules, this.customRules, useMrs, this.rulesetMirror);
        this.config['rule-providers'] = {
            ...site_rule_providers,
            ...ip_rule_providers
        };
        const ruleResults = emitClashRules(rules, this.t);

        // Add proxy-providers if we have any
        if (this.providerUrls.length > 0) {
            this.config['proxy-providers'] = {
                ...this.config['proxy-providers'],
                ...this.generateProxyProviders()
            };
        }

        sanitizeClashProxyGroups(this.config);
        this.validateProxyGroups();

        this.config.rules = [
            ...ruleResults,
            `MATCH,${this.t('outboundNames.Fall Back')}`
        ];

        // Enable Clash UI (external controller/dashboard) when requested or when custom UI params are provided
        if (this.enableClashUI || this.externalController || this.externalUiDownloadUrl) {
            const defaultController = '0.0.0.0:9090';
            const defaultUiPath = './ui';
            const defaultUiName = 'zashboard';
            const defaultUiUrl = 'https://gh-proxy.com/https://github.com/Zephyruso/zashboard/archive/refs/heads/gh-pages.zip';
            const defaultSecret = '';

            const controller = this.externalController || this.config['external-controller'] || defaultController;
            const uiPath = this.config['external-ui'] || defaultUiPath;
            const uiName = this.config['external-ui-name'] || defaultUiName;
            const uiUrl = this.externalUiDownloadUrl || this.config['external-ui-url'] || defaultUiUrl;
            const secret = this.config['secret'] ?? defaultSecret;

            this.config['external-controller'] = controller;
            this.config['external-ui'] = uiPath;
            this.config['external-ui-name'] = uiName;
            this.config['external-ui-url'] = uiUrl;
            this.config['secret'] = secret;
        }

        const dumped = yaml.dump(this.config, { noRefs: true, lineWidth: -1 });
        if (this.clashKernel === 'legacy' && this.skippedLegacyProtocols.length > 0) {
            return `# Subsinker 内核兼容保护：Clash Legacy (Premium) 模式已自动跳过 ${this.skippedLegacyProtocols.length} 个不兼容现代协议节点\n${dumped}`;
        }
        return dumped;
    }
}
