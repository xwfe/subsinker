import { BaseConfigBuilder } from './BaseConfigBuilder.js';
import { groupProxiesByCountry } from '../utils.js';
import { resolveRuleSetBaseUrls, generateRules, DIRECT_DEFAULT_RULES } from '../config/index.js';
import { addProxyWithDedup } from './helpers/proxyHelpers.js';
import { buildSelectorMembers, buildNodeSelectMembers, buildCustomRuleMembers, uniqueNames } from './helpers/groupBuilder.js';

const HTTP_SCHEME = ['http:', '//'].join('');
const HTTPS_SCHEME = ['https:', '//'].join('');
const DEFAULT_LATENCY_URL = `${HTTP_SCHEME}www.gstatic.com/generate_204`;

export const QUANX_CONFIG = {
    general: {
        network_check_url: `${HTTP_SCHEME}www.apple.com/library/test/success.html`,
        server_check_url: DEFAULT_LATENCY_URL,
        dns_exclusion_list: '*.cmpassport.com, *.jegotrip.com.cn, *.icitymobile.mobi, id6.me',
        excluded_routes: '192.168.0.0/16, 172.16.0.0/12, 100.64.0.0/10, 10.0.0.0/8'
    },
    dns: [
        'server=119.29.29.29',
        'server=223.5.5.5',
        `doh-server=${HTTPS_SCHEME}dns.alidns.com/dns-query`
    ]
};

function extractQuanxTag(line) {
    if (typeof line !== 'string') return '';
    const m = line.match(/,\s*tag\s*=\s*([^,\r\n]+)\s*$/i);
    return m ? m[1].trim() : '';
}

function replaceQuanxTag(line, nextTag) {
    if (typeof line !== 'string') return line;
    return line.replace(/,\s*tag\s*=\s*([^,\r\n]+)\s*$/i, `, tag=${nextTag}`);
}

function stripQuanxTag(line) {
    if (typeof line !== 'string') return '';
    return line.replace(/,\s*tag\s*=\s*([^,\r\n]+)\s*$/i, '').trim();
}

export class QuantumultXConfigBuilder extends BaseConfigBuilder {
    constructor(inputString, selectedRules, customRules, baseConfig, lang, userAgent, groupByCountry = false, includeAutoSelect = true) {
        const resolvedBaseConfig = baseConfig ?? QUANX_CONFIG;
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
        return this.getProxies().filter(line => typeof line === 'string' && !line.trimStart().startsWith(';') && !line.trimStart().startsWith('#'));
    }

    getProxyList() {
        return this.getValidProxies().map(line => this.getProxyName(line)).filter(Boolean);
    }

    getProxyName(line) {
        return extractQuanxTag(line);
    }

    convertProxy(proxy) {
        if (!proxy || typeof proxy !== 'object') return null;
        if (proxy.tls?.reality?.enabled) {
            this.skippedUnsupportedProtocols.push(`${proxy.tag} (${proxy.type}+reality)`);
            return `; ${proxy.tag} - Unsupported proxy type in Quantumult X: ${proxy.type}+reality`;
        }

        const hostPort = `${proxy.server}:${proxy.server_port}`;
        const sni = proxy.tls?.server_name || '';
        const tlsVerify = proxy.tls?.insecure ? 'false' : 'true';
        const wsTransport = proxy.transport?.type === 'ws';
        const wsPath = wsTransport ? (proxy.transport?.path || '/') : '';
        const wsHost = wsTransport ? (proxy.transport?.headers?.host || proxy.transport?.headers?.Host || sni || '') : '';
        const cleanTag = String(proxy.tag || '').replace(/,/g, ' ');

        switch (proxy.type) {
            case 'shadowsocks': {
                let line = `shadowsocks=${hostPort}, method=${proxy.method}, password=${proxy.password}`;
                if (proxy.plugin === 'obfs-local' || proxy.plugin === 'obfs') {
                    const mode = proxy.plugin_opts?.mode || 'http';
                    line += `, obfs=${mode}`;
                    if (proxy.plugin_opts?.host) line += `, obfs-host=${proxy.plugin_opts.host}`;
                }
                line += `, fast-open=${proxy.tcp_fast_open ? 'true' : 'false'}, udp-relay=${proxy.udp === false ? 'false' : 'true'}, tag=${cleanTag}`;
                return line;
            }
            case 'ssr': {
                let line = `shadowsocks=${hostPort}, method=${proxy.method}, password=${proxy.password}, ssr-protocol=${proxy.protocol || 'origin'}`;
                if (proxy.protocol_param) line += `, ssr-protocol-param=${proxy.protocol_param}`;
                line += `, obfs=${proxy.obfs || 'plain'}`;
                if (proxy.obfs_param) line += `, obfs-host=${proxy.obfs_param}`;
                line += `, fast-open=false, udp-relay=${proxy.udp === false ? 'false' : 'true'}, tag=${cleanTag}`;
                return line;
            }
            case 'vmess': {
                const rawCipher = String(proxy.security || '').toLowerCase();
                const method = (!rawCipher || rawCipher === 'auto') ? 'chacha20-ietf-poly1305' : rawCipher;
                let line = `vmess=${hostPort}, method=${method}, password=${proxy.uuid}`;
                if (wsTransport && proxy.tls?.enabled) {
                    line += `, obfs=wss, obfs-uri=${wsPath}`;
                    if (wsHost) line += `, obfs-host=${wsHost}`;
                    line += `, tls-verification=${tlsVerify}`;
                } else if (wsTransport) {
                    line += `, obfs=ws, obfs-uri=${wsPath}`;
                    if (wsHost) line += `, obfs-host=${wsHost}`;
                } else if (proxy.tls?.enabled) {
                    line += `, obfs=over-tls`;
                    if (sni) line += `, obfs-host=${sni}`;
                    line += `, tls-verification=${tlsVerify}`;
                }
                line += `, fast-open=false, udp-relay=${proxy.udp === false ? 'false' : 'true'}, tag=${cleanTag}`;
                return line;
            }
            case 'trojan': {
                let line = `trojan=${hostPort}, password=${proxy.password}`;
                if (wsTransport) {
                    line += `, obfs=wss, obfs-uri=${wsPath}`;
                    if (wsHost) line += `, obfs-host=${wsHost}`;
                } else {
                    line += ', over-tls=true';
                    if (sni) line += `, tls-host=${sni}`;
                }
                line += `, tls-verification=${tlsVerify}, fast-open=false, udp-relay=${proxy.udp === false ? 'false' : 'true'}, tag=${cleanTag}`;
                return line;
            }
            case 'http': {
                let line = `http=${hostPort}`;
                if (proxy.username !== undefined && proxy.username !== '') {
                    line += `, username=${proxy.username}, password=${proxy.password || ''}`;
                }
                if (proxy.tls?.enabled) {
                    line += ', over-tls=true';
                    if (sni) line += `, tls-host=${sni}`;
                    line += `, tls-verification=${tlsVerify}`;
                }
                line += `, fast-open=false, tag=${cleanTag}`;
                return line;
            }
            case 'socks':
            case 'socks5': {
                let line = `socks5=${hostPort}`;
                if (proxy.username !== undefined && proxy.username !== '') {
                    line += `, username=${proxy.username}, password=${proxy.password || ''}`;
                }
                if (proxy.tls?.enabled) {
                    line += ', over-tls=true';
                    if (sni) line += `, tls-host=${sni}`;
                    line += `, tls-verification=${tlsVerify}`;
                }
                line += `, fast-open=false, udp-relay=${proxy.udp === false ? 'false' : 'true'}, tag=${cleanTag}`;
                return line;
            }
            default: {
                this.skippedUnsupportedProtocols.push(`${proxy.tag} (${proxy.type})`);
                return `; ${proxy.tag} - Unsupported proxy type in Quantumult X: ${proxy.type}`;
            }
        }
    }

    addProxyToConfig(proxyLine) {
        this.config.proxies = this.config.proxies || [];
        if (typeof proxyLine === 'string' && proxyLine.trimStart().startsWith(';')) {
            this.config.proxies.push(proxyLine);
            return;
        }
        addProxyWithDedup(this.config.proxies, proxyLine, {
            getName: item => extractQuanxTag(item),
            setName: (val, name) => replaceQuanxTag(val, name),
            isSame: (existing, incoming) => {
                if (typeof existing !== 'string' || typeof incoming !== 'string') return false;
                if (existing.trimStart().startsWith(';') || incoming.trimStart().startsWith(';')) return false;
                return stripQuanxTag(existing) === stripQuanxTag(incoming);
            },
            dedupe: this.filterOptions?.dedupe !== false
        });
    }

    normalizePolicyTarget(target) {
        if (target === 'DIRECT') return 'direct';
        if (target === 'REJECT') return 'reject';
        return target;
    }

    createStaticPolicy(name, members = []) {
        const clean = uniqueNames(members).map(m => this.normalizePolicyTarget(m));
        const fallbackMembers = clean.length > 0 ? clean : ['direct'];
        return `static=${name}, ${fallbackMembers.join(', ')}`;
    }

    createLatencyPolicy(name, members = []) {
        const clean = uniqueNames(members).map(m => this.normalizePolicyTarget(m));
        return `url-latency-benchmark=${name}, ${clean.join(', ')}, check-interval=300, tolerance=50`;
    }

    getPolicyName(line) {
        if (typeof line !== 'string') return '';
        const eq = line.indexOf('=');
        if (eq < 0) return '';
        const rest = line.slice(eq + 1);
        return rest.split(',')[0].trim();
    }

    hasProxyGroup(name) {
        const target = String(name || '').trim();
        return (this.config.policies || []).some(p => this.getPolicyName(p) === target);
    }

    addAutoSelectGroup(proxyList) {
        if (!this.includeAutoSelect || proxyList.length === 0) return;
        this.config.policies = this.config.policies || [];
        const name = this.t('outboundNames.Auto Select');
        if (this.hasProxyGroup(name)) return;
        this.config.policies.push(this.createLatencyPolicy(name, proxyList));
    }

    addNodeSelectGroup(proxyList) {
        this.config.policies = this.config.policies || [];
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
        this.config.policies.unshift(this.createStaticPolicy(name, options));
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
            this.config.policies.push(this.createStaticPolicy(name, options));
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
            this.config.policies.push(this.createStaticPolicy(rule.name, options));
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
        this.config.policies.push(this.createStaticPolicy(name, options));
    }

    addCountryGroups() {
        const proxies = this.getValidProxies();
        const countryGroups = groupProxiesByCountry(proxies, { getName: p => this.getProxyName(p) });
        const existing = new Set((this.config.policies || []).map(p => this.getPolicyName(p)));

        const manualNames = proxies.map(p => this.getProxyName(p)).filter(Boolean);
        const manualGroupName = manualNames.length > 0 ? this.t('outboundNames.Manual Switch') : null;
        if (manualGroupName && !existing.has(manualGroupName)) {
            this.config.policies.push(this.createStaticPolicy(manualGroupName, manualNames));
            existing.add(manualGroupName);
        }

        const countryGroupNames = [];
        Object.keys(countryGroups).sort((a, b) => a.localeCompare(b)).forEach(country => {
            const { emoji, name, proxies: members } = countryGroups[country];
            if (!members || members.length === 0) return;
            const groupName = `${emoji} ${name}`;
            countryGroupNames.push(groupName);
            if (!existing.has(groupName)) {
                this.config.policies.push(this.createLatencyPolicy(groupName, members));
                existing.add(groupName);
            }
        });

        const nodeSelectName = this.t('outboundNames.Node Select');
        const idx = (this.config.policies || []).findIndex(p => this.getPolicyName(p) === nodeSelectName);
        if (idx >= 0) {
            const rebuilt = buildNodeSelectMembers({
                proxyList: [],
                translator: this.t,
                groupByCountry: true,
                manualGroupName,
                countryGroupNames,
                includeAutoSelect: this.includeAutoSelect && proxies.length > 0
            });
            this.config.policies[idx] = this.createStaticPolicy(nodeSelectName, rebuilt);
        }

        this.countryGroupNames = countryGroupNames;
        this.manualGroupName = manualGroupName;
    }

    formatConfig() {
        const rules = generateRules(this.selectedRules, this.customRules);
        const { surgeSite, surgeIp } = resolveRuleSetBaseUrls(this.rulesetMirror);
        const out = [];

        out.push('[general]');
        if (this.config.general) {
            Object.entries(this.config.general).forEach(([k, v]) => out.push(`${k}=${v}`));
        }

        out.push('\n[dns]');
        if (Array.isArray(this.config.dns)) {
            out.push(...this.config.dns);
        }

        out.push('\n[policy]');
        if (Array.isArray(this.config.policies)) {
            out.push(...this.config.policies);
        }

        out.push('\n[server_local]');
        if (this.skippedUnsupportedProtocols.length > 0) {
            out.push(`; Subsinker 客户端兼容保护：已自动跳过 ${this.skippedUnsupportedProtocols.length} 个 Quantumult X 不支持的协议节点`);
        }
        if (Array.isArray(this.config.proxies)) {
            out.push(...this.config.proxies);
        }

        out.push('\n[filter_remote]');
        rules.filter(r => r.site_rules && r.site_rules[0] !== '').forEach(rule => {
            const policy = this.normalizePolicyTarget(this.t(`outboundNames.${rule.outbound}`));
            rule.site_rules.forEach(site => {
                out.push(`${surgeSite}${site}.conf, tag=${site}, force-policy=${policy}, update-interval=86400, opt-parser=true, enabled=true`);
            });
        });
        rules.filter(r => r.ip_rules && r.ip_rules[0] !== '').forEach(rule => {
            const policy = this.normalizePolicyTarget(this.t(`outboundNames.${rule.outbound}`));
            rule.ip_rules.forEach(ip => {
                out.push(`${surgeIp}${ip}.txt, tag=${ip}-ip, force-policy=${policy}, update-interval=86400, opt-parser=true, enabled=true`);
            });
        });

        out.push('\n[filter_local]');
        rules.filter(r => !!r.domain_suffix).forEach(rule => {
            const policy = this.normalizePolicyTarget(this.t(`outboundNames.${rule.outbound}`));
            rule.domain_suffix.forEach(s => out.push(`host-suffix, ${s}, ${policy}`));
        });
        rules.filter(r => !!r.domain_keyword).forEach(rule => {
            const policy = this.normalizePolicyTarget(this.t(`outboundNames.${rule.outbound}`));
            rule.domain_keyword.forEach(k => out.push(`host-keyword, ${k}, ${policy}`));
        });
        rules.filter(r => !!r.ip_cidr).forEach(rule => {
            const policy = this.normalizePolicyTarget(this.t(`outboundNames.${rule.outbound}`));
            rule.ip_cidr.forEach(c => {
                const ruleType = String(c).includes(':') ? 'ip6-cidr' : 'ip-cidr';
                out.push(`${ruleType}, ${c}, ${policy}, no-resolve`);
            });
        });
        out.push(`final, ${this.normalizePolicyTarget(this.t('outboundNames.Fall Back'))}`);

        return out.join('\n');
    }
}
