import { SurgeConfigBuilder } from './SurgeConfigBuilder.js';

const HTTP_SCHEME = ['http:', '//'].join('');
const HTTPS_SCHEME = ['https:', '//'].join('');

export const SURFBOARD_CONFIG = {
    general: {
        'dns-server': '119.29.29.29, 223.5.5.5, system',
        'doh-server': `${HTTPS_SCHEME}dns.alidns.com/dns-query`,
        'skip-proxy': '127.0.0.1, 192.168.0.0/16, 10.0.0.0/8, 172.16.0.0/12, 100.64.0.0/10, localhost, *.local',
        'proxy-test-url': `${HTTP_SCHEME}www.gstatic.com/generate_204`,
        'internet-test-url': `${HTTP_SCHEME}connect.rom.miui.com/generate_204`,
        'test-timeout': 5,
        'always-real-ip': '*.srv.nintendo.net, *.stun.playstation.net, xbox.*.microsoft.com, *.xboxlive.com',
        'hijack-dns': '8.8.8.8:53, 8.8.4.4:53',
        'udp-policy-not-supported-behaviour': 'REJECT'
    }
};

const SURFBOARD_SUPPORTED_TYPES = new Set([
    'shadowsocks',
    'vmess',
    'trojan',
    'hysteria2',
    'socks',
    'socks5',
    'http'
]);

export class SurfboardConfigBuilder extends SurgeConfigBuilder {
    constructor(inputString, selectedRules, customRules, baseConfig, lang, userAgent, groupByCountry, includeAutoSelect = true) {
        const resolvedBaseConfig = baseConfig ?? SURFBOARD_CONFIG;
        super(inputString, selectedRules, customRules, resolvedBaseConfig, lang, userAgent, groupByCountry, includeAutoSelect);
    }

    convertProxy(proxy) {
        if (!proxy || typeof proxy !== 'object') return null;
        if (!SURFBOARD_SUPPORTED_TYPES.has(proxy.type) || proxy.tls?.reality?.enabled) {
            this.skippedUnsupportedProtocols = this.skippedUnsupportedProtocols || [];
            const protoLabel = proxy.tls?.reality?.enabled ? `${proxy.type}+reality` : proxy.type;
            this.skippedUnsupportedProtocols.push(`${proxy.tag} (${protoLabel})`);
            return `# ${proxy.tag} - Unsupported proxy type in Surfboard: ${protoLabel}`;
        }
        return super.convertProxy(proxy);
    }

    formatConfig() {
        const raw = super.formatConfig();
        return raw
            .replace(/已自动跳过 (\d+) 个 Surge 不支持的协议节点/g, '已自动跳过 $1 个 Surfboard 不支持的协议节点')
            .replace(/Surge 未启用前置代理/g, 'Surfboard 未启用前置代理')
            .split('\n')
            .filter(line => !line.startsWith('SRC-IP,') && !line.startsWith('# SRC-IP-CIDR not supported by Surge'))
            .join('\n');
    }
}
