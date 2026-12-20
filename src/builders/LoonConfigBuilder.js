import { BaseConfigBuilder } from './BaseConfigBuilder.js';
import { groupProxiesByCountry } from '../utils.js';
import { resolveRuleSetBaseUrls, generateRules, DIRECT_DEFAULT_RULES } from '../config/index.js';
import { addProxyWithDedup } from './helpers/proxyHelpers.js';
import { buildSelectorMembers, buildNodeSelectMembers, buildCustomRuleMembers, uniqueNames } from './helpers/groupBuilder.js';

const HTTP_SCHEME = ['http:', '//'].join('');
const HTTPS_SCHEME = ['https:', '//'].join('');
const DEFAULT_TEST_URL = `${HTTP_SCHEME}www.gstatic.com/generate_204`;

export const LOON_CONFIG = {
    general: {
        ipv6: false,
        'dns-server': '119.29.29.29, 223.5.5.5, system',
        'doh-server': `${HTTPS_SCHEME}dns.alidns.com/dns-query`,
        'allow-udp-proxy': true,
        'host': '127.0.0.1',
        'skip-proxy': '192.168.0.0/16, 10.0.0.0/8, 172.16.0.0/12, localhost, *.local, e.crashlytics.com',
        'bypass-tun': '10.0.0.0/8, 100.64.0.0/10, 127.0.0.0/8, 169.254.0.0/16, 172.16.0.0/12, 192.168.0.0/16',
        'proxy-test-url': DEFAULT_TEST_URL,
        'internet-test-url': `${HTTP_SCHEME}captive.apple.com`,
        'test-timeout': 5
    }
};

function quoteLoonValue(val) {
    const str = String(val ?? '');
    return `"${str.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
}

export class LoonConfigBuilder extends BaseConfigBuilder {
    constructor(inputString, selectedRules, customRules, baseConfig, lang, userAgent, groupByCountry = false, includeAutoSelect = true) {
        const resolvedBaseConfig = baseConfig ?? LOON_CONFIG;
        super(inputString, resolvedBaseConfig, lang, userAgent, groupByCountry, includeAutoSelect);
        this.selectedRules = selectedRules;
        this.customRules = customRules;
        this.countryGroupNames = [];
        this.manualGroupName = null;
        this.skippedUnsupportedProtocols = [];
    }

    getProxies() {
        return this.config.proxies || [];
    }

    getValidProxies() {
        return this.getProxies().filter(line => typeof line === 'string' && !line.trimStart().startsWith('#'));
    }

    getProxyList() {
        return this.getValidProxies().map(line => this.getProxyName(line));
    }

    getProxyName(line) {
        return String(line || '').split('=')[0].trim();
    }

    convertProxy(proxy) {
        if (!proxy || typeof proxy !== 'object') return null;
        if (proxy.tls?.reality?.enabled) {
            this.skippedUnsupportedProtocols.push(`${proxy.tag} (${proxy.type}+reality)`);
            return `# ${proxy.tag} - Unsupported proxy type in Loon: ${proxy.type}+reality`;
        }

        const sni = proxy.tls?.server_name || '';
        const insecure = Boolean(proxy.tls?.insecure);
        const wsTransport = proxy.transport?.type === 'ws';
        const wsPath = wsTransport ? (proxy.transport?.path || '/') : '';
        const wsHost = wsTransport ? (proxy.transport?.headers?.host || proxy.transport?.headers?.Host || '') : '';

        let line;
        switch (proxy.type) {
            case 'shadowsocks': {
                line = `${proxy.tag} = Shadowsocks,${proxy.server},${proxy.server_port},${proxy.method},${quoteLoonValue(proxy.password)}`;
                if (proxy.udp !== false) line += ',udp=true';
                if (proxy.tcp_fast_open) line += ',fast-open=true';
                break;
            }
            case 'ssr': {
                line = `${proxy.tag} = ShadowsocksR,${proxy.server},${proxy.server_port},${proxy.method},${quoteLoonValue(proxy.password)},protocol=${proxy.protocol || 'origin'}`;
                if (proxy.protocol_param) line += `,protocol-param=${proxy.protocol_param}`;
                line += `,obfs=${proxy.obfs || 'plain'}`;
                if (proxy.obfs_param) line += `,obfs-param=${proxy.obfs_param}`;
                if (proxy.udp !== false) line += ',udp=true';
                break;
            }
            case 'vmess': {
                const cipher = proxy.security && proxy.security !== 'auto' ? proxy.security : 'auto';
                const transport = wsTransport ? 'ws' : 'tcp';
                line = `${proxy.tag} = vmess,${proxy.server},${proxy.server_port},${cipher},${quoteLoonValue(proxy.uuid)},transport=${transport}`;
                if (wsTransport) {
                    line += `,path=${wsPath}`;
                    if (wsHost) line += `,host=${wsHost}`;
                }
                if (proxy.tls?.enabled) {
                    line += ',over-tls=true';
                    if (sni) line += `,tls-name=${sni}`;
                    if (insecure) line += ',skip-cert-verify=true';
                } else {
                    line += ',over-tls=false';
                }
                if (proxy.udp !== false) line += ',udp=true';
                break;
            }
            case 'trojan': {
                line = `${proxy.tag} = trojan,${proxy.server},${proxy.server_port},${quoteLoonValue(proxy.password)}`;
                if (sni) line += `,tls-name=${sni}`;
                if (insecure) line += ',skip-cert-verify=true';
                if (wsTransport) {
                    line += `,transport=ws,path=${wsPath}`;
                    if (wsHost) line += `,host=${wsHost}`;
                }
                if (proxy.udp !== false) line += ',udp=true';
                break;
            }
            case 'hysteria2': {
                line = `${proxy.tag} = Hysteria2,${proxy.server},${proxy.server_port},${quoteLoonValue(proxy.password || '')}`;
                if (sni) line += `,tls-name=${sni}`;
                if (insecure) line += ',skip-cert-verify=true';
                if (proxy.obfs?.type === 'salamander' && proxy.obfs?.password) {
                    line += `,salamander-password=${quoteLoonValue(proxy.obfs.password)}`;
                }
                if (proxy.udp !== false) line += ',udp=true';
                break;
            }
            case 'tuic': {
                line = `${proxy.tag} = tuic,${proxy.server},${proxy.server_port},${quoteLoonValue(proxy.uuid || '')},${quoteLoonValue(proxy.password || '')}`;
                if (sni) line += `,tls-name=${sni}`;
                if (Array.isArray(proxy.tls?.alpn) && proxy.tls.alpn.length > 0) {
                    line += `,alpn=${proxy.tls.alpn.join(',')}`;
                }
                if (insecure) line += ',skip-cert-verify=true';
                break;
            }
            case 'http': {
                const proto = proxy.tls?.enabled ? 'https' : 'http';
                line = `${proxy.tag} = ${proto},${proxy.server},${proxy.server_port}`;
                if (proxy.username !== undefined && proxy.username !== '') {
                    line += `,${proxy.username},${quoteLoonValue(proxy.password || '')}`;
                }
                if (proxy.tls?.enabled) {
                    if (sni) line += `,tls-name=${sni}`;
                    if (insecure) line += ',skip-cert-verify=true';
                }
                break;
            }
            case 'socks':
            case 'socks5': {
                const proto = proxy.tls?.enabled ? 'socks5-tls' : 'socks5';
                line = `${proxy.tag} = ${proto},${proxy.server},${proxy.server_port}`;
                if (proxy.username !== undefined && proxy.username !== '') {
                    line += `,${proxy.username},${quoteLoonValue(proxy.password || '')}`;
                }
                if (proxy.tls?.enabled) {
                    if (sni) line += `,tls-name=${sni}`;
                    if (insecure) line += ',skip-cert-verify=true';
                }
                if (proxy.udp !== false) line += ',udp=true';
                break;
            }
            default: {
                this.skippedUnsupportedProtocols.push(`${proxy.tag} (${proxy.type})`);
                return `# ${proxy.tag} - Unsupported proxy type in Loon: ${proxy.type}`;
            }
        }

        return line;
    }

    addProxyToConfig(proxyLine) {
        this.config.proxies = this.config.proxies || [];
        addProxyWithDedup(this.config.proxies, proxyLine, {
            getName: item => this.getProxyName(item),
            setName: (value, name) => {
                const eqPos = typeof value === 'string' ? value.indexOf('=') : -1;
                return eqPos > 0 ? `${name} ${value.slice(eqPos)}` : value;
            },
            isSame: (existing, incoming) => {
                if (typeof existing !== 'string' || typeof incoming !== 'string') return false;
                return existing.slice(existing.indexOf('=')) === incoming.slice(incoming.indexOf('='));
            },
            dedupe: this.filterOptions?.dedupe !== false
        });
    }

    hasProxyGroup(name) {
        const target = String(name || '').trim();
        if (!target) return false;
        return (this.config['proxy-groups'] || []).some(g => this.getProxyName(g) === target);
    }

    createProxyGroup(name, type, options = [], extra = '') {
        const clean = uniqueNames(options);
        const members = clean.length > 0 ? `, ${clean.join(', ')}` : '';
        return `${name} = ${type}${members}${extra}`;
    }

    addAutoSelectGroup(proxyList) {
        if (!this.includeAutoSelect || proxyList.length === 0) return;
        this.config['proxy-groups'] = this.config['proxy-groups'] || [];
        const name = this.t('outboundNames.Auto Select');
        if (this.hasProxyGroup(name)) return;
        this.config['proxy-groups'].push(
            this.createProxyGroup(name, 'url-test', proxyList, `, url = ${DEFAULT_TEST_URL}, interval = 300`)
        );
    }

    addNodeSelectGroup(proxyList) {
        this.config['proxy-groups'] = this.config['proxy-groups'] || [];
        const name = this.t('outboundNames.Node Select');
        if (this.hasProxyGroup(name)) return;
        const options = buildNodeSelectMembers({
            proxyList,
            translator: this.t,
            groupByCountry: false,
            manualGroupName: this.manualGroupName,
            countryGroupNames: this.countryGroupNames,
            includeAutoSelect: this.includeAutoSelect && proxyList.length > 0
        });
        this.config['proxy-groups'].push(this.createProxyGroup(name, 'select', options));
    }

    addOutboundGroups(outbounds, proxyList) {
        outbounds.forEach(outbound => {
            if (outbound === this.t('outboundNames.Node Select')) return;
            const name = this.t(`outboundNames.${outbound}`);
            if (this.hasProxyGroup(name)) return;
            let options = buildSelectorMembers({
                proxyList,
                translator: this.t,
                groupByCountry: this.groupByCountry,
                manualGroupName: this.manualGroupName,
                countryGroupNames: this.countryGroupNames,
                includeAutoSelect: this.includeAutoSelect && proxyList.length > 0
            });
            if (DIRECT_DEFAULT_RULES.has(outbound)) {
                options = ['DIRECT', ...options.filter(p => p !== 'DIRECT')];
            }
            this.config['proxy-groups'].push(this.createProxyGroup(name, 'select', options));
        });
    }

    addCustomRuleGroups(proxyList) {
        if (!Array.isArray(this.customRules)) return;
        this.customRules.forEach(rule => {
            if (!rule?.name || this.hasProxyGroup(rule.name)) return;
            const options = buildCustomRuleMembers({
                proxyList,
                translator: this.t,
                manualGroupName: this.manualGroupName,
                includeAutoSelect: this.includeAutoSelect && proxyList.length > 0
            });
            this.config['proxy-groups'].push(this.createProxyGroup(rule.name, 'select', options));
        });
    }

    addFallBackGroup(proxyList) {
        const name = this.t('outboundNames.Fall Back');
        if (this.hasProxyGroup(name)) return;
        const options = buildSelectorMembers({
            proxyList,
            translator: this.t,
            groupByCountry: this.groupByCountry,
            manualGroupName: this.manualGroupName,
            countryGroupNames: this.countryGroupNames,
            includeAutoSelect: this.includeAutoSelect && proxyList.length > 0
        });
        this.config['proxy-groups'].push(this.createProxyGroup(name, 'select', options));
    }

    addCountryGroups() {
        const proxies = this.getValidProxies();
        const countryGroups = groupProxiesByCountry(proxies, { getName: p => this.getProxyName(p) });
        const existing = new Set((this.config['proxy-groups'] || []).map(g => this.getProxyName(g)));

        const manualNames = proxies.map(p => this.getProxyName(p)).filter(Boolean);
        const manualGroupName = manualNames.length > 0 ? this.t('outboundNames.Manual Switch') : null;
        if (manualGroupName && !existing.has(manualGroupName)) {
            this.config['proxy-groups'].push(this.createProxyGroup(manualGroupName, 'select', manualNames));
            existing.add(manualGroupName);
        }

        const countryGroupNames = [];
        Object.keys(countryGroups).sort((a, b) => a.localeCompare(b)).forEach(country => {
            const { emoji, name, proxies: members } = countryGroups[country];
            const groupName = `${emoji} ${name}`;
            countryGroupNames.push(groupName);
            if (!existing.has(groupName)) {
                this.config['proxy-groups'].push(
                    this.createProxyGroup(groupName, 'url-test', members, `, url = ${DEFAULT_TEST_URL}, interval = 300`)
                );
                existing.add(groupName);
            }
        });

        const nodeSelectName = this.t('outboundNames.Node Select');
        const idx = (this.config['proxy-groups'] || []).findIndex(g => this.getProxyName(g) === nodeSelectName);
        if (idx >= 0) {
            const rebuilt = buildNodeSelectMembers({
                proxyList: [],
                translator: this.t,
                groupByCountry: true,
                manualGroupName,
                countryGroupNames,
                includeAutoSelect: this.includeAutoSelect && proxies.length > 0
            });
            this.config['proxy-groups'][idx] = this.createProxyGroup(nodeSelectName, 'select', rebuilt);
        }

        this.countryGroupNames = countryGroupNames;
        this.manualGroupName = manualGroupName;
    }

    formatConfig() {
        const rules = generateRules(this.selectedRules, this.customRules);
        const { surgeSite, surgeIp } = resolveRuleSetBaseUrls(this.rulesetMirror);
        const out = [];

        out.push('[General]');
        if (this.config.general) {
            Object.entries(this.config.general).forEach(([k, v]) => {
                out.push(`${k} = ${v}`);
            });
        }

        out.push('\n[Proxy]');
        if (this.skippedUnsupportedProtocols.length > 0) {
            out.push(`# SubSinker 客户端兼容保护：已自动跳过 ${this.skippedUnsupportedProtocols.length} 个 Loon 不支持的协议节点`);
        }
        if (Array.isArray(this.config.proxies)) {
            out.push(...this.config.proxies);
        }

        out.push('\n[Proxy Group]');
        if (Array.isArray(this.config['proxy-groups'])) {
            out.push(...this.config['proxy-groups']);
        }

        out.push('\n[Remote Rule]');
        rules.filter(r => r.site_rules && r.site_rules[0] !== '').forEach(rule => {
            const target = this.t(`outboundNames.${rule.outbound}`);
            rule.site_rules.forEach(site => {
                out.push(`${surgeSite}${site}.conf, policy=${target}, tag=${site}, enabled=true`);
            });
        });
        rules.filter(r => r.ip_rules && r.ip_rules[0] !== '').forEach(rule => {
            const target = this.t(`outboundNames.${rule.outbound}`);
            rule.ip_rules.forEach(ip => {
                out.push(`${surgeIp}${ip}.txt, policy=${target}, tag=${ip}-ip, enabled=true`);
            });
        });

        out.push('\n[Rule]');
        rules.filter(r => !!r.domain_suffix).forEach(rule => {
            const target = this.t(`outboundNames.${rule.outbound}`);
            rule.domain_suffix.forEach(s => out.push(`DOMAIN-SUFFIX,${s},${target}`));
        });
        rules.filter(r => !!r.domain_keyword).forEach(rule => {
            const target = this.t(`outboundNames.${rule.outbound}`);
            rule.domain_keyword.forEach(k => out.push(`DOMAIN-KEYWORD,${k},${target}`));
        });
        rules.filter(r => !!r.ip_cidr).forEach(rule => {
            const target = this.t(`outboundNames.${rule.outbound}`);
            rule.ip_cidr.forEach(c => out.push(`IP-CIDR,${c},${target},no-resolve`));
        });
        out.push(`FINAL,${this.t('outboundNames.Fall Back')}`);

        return out.join('\n');
    }
}
