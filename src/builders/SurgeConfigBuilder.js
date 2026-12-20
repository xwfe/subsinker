import { BaseConfigBuilder } from './BaseConfigBuilder.js';
import { groupProxiesByCountry } from '../utils.js';
import { SURGE_CONFIG, resolveRuleSetBaseUrls, generateRules, getOutbounds, PREDEFINED_RULE_SETS, DIRECT_DEFAULT_RULES } from '../config/index.js';
import { addProxyWithDedup } from './helpers/proxyHelpers.js';
import { buildSelectorMembers, buildNodeSelectMembers, buildCustomRuleMembers, uniqueNames } from './helpers/groupBuilder.js';

export class SurgeConfigBuilder extends BaseConfigBuilder {
    constructor(inputString, selectedRules, customRules, baseConfig, lang, userAgent, groupByCountry, includeAutoSelect = true) {
        const resolvedBaseConfig = baseConfig ?? SURGE_CONFIG;
        super(inputString, resolvedBaseConfig, lang, userAgent, groupByCountry, includeAutoSelect);
        this.selectedRules = selectedRules;
        this.customRules = customRules;
        this.subscriptionUrl = null;
        this.updateIntervalHours = null;
        this.countryGroupNames = [];
        this.manualGroupName = null;
    }

    setSubscriptionUrl(url) {
        this.subscriptionUrl = url;
        return this;
    }

    setUpdateIntervalHours(hours) {
        const parsed = Number(hours);
        this.updateIntervalHours = (Number.isInteger(parsed) && parsed >= 1 && parsed <= 8760) ? parsed : null;
        return this;
    }

    getProxies() {
        return this.config.proxies || [];
    }

    /**
     * Get only valid proxies (filter out comment lines for unsupported types)
     * @returns {string[]} Array of valid proxy strings (excluding comments)
     */
    getValidProxies() {
        return this.getProxies().filter(proxy =>
            typeof proxy === 'string' && !proxy.trimStart().startsWith('#')
        );
    }

    /**
     * Override getProxyList to exclude unsupported proxy comments from groups
     * Fixes issue #299: comment strings were incorrectly added to proxy groups
     */
    getProxyList() {
        return this.getValidProxies().map(proxy => this.getProxyName(proxy));
    }

    getProxyName(proxy) {
        return proxy.split('=')[0].trim();
    }

    convertProxy(proxy) {
        let surgeProxy;
        switch (proxy.type) {
            case 'shadowsocks':
                surgeProxy = `${proxy.tag} = ss, ${proxy.server}, ${proxy.server_port}, encrypt-method=${proxy.method}, password=${proxy.password}`;
                break;
            case 'vmess':
                surgeProxy = `${proxy.tag} = vmess, ${proxy.server}, ${proxy.server_port}, username=${proxy.uuid}`;
                if (proxy.alter_id == 0) {
                    surgeProxy += ', vmess-aead=true';
                }
                if (proxy.tls?.enabled) {
                    surgeProxy += ', tls=true';
                    if (proxy.tls.server_name) {
                        surgeProxy += `, sni=${proxy.tls.server_name}`;
                    }
                    if (proxy.tls.insecure) {
                        surgeProxy += ', skip-cert-verify=true';
                    }
                    if (proxy.tls.alpn) {
                        surgeProxy += `, alpn=${proxy.tls.alpn.join(',')}`;
                    }
                }
                if (proxy.transport?.type === 'ws') {
                    surgeProxy += `, ws=true, ws-path=${proxy.transport.path}`;
                    if (proxy.transport.headers) {
                        surgeProxy += `, ws-headers=Host:${proxy.transport.headers.host}`;
                    }
                } else if (proxy.transport?.type === 'grpc') {
                    surgeProxy += `, grpc-service-name=${proxy.transport.service_name}`;
                }
                break;
            case 'trojan':
                surgeProxy = `${proxy.tag} = trojan, ${proxy.server}, ${proxy.server_port}, password=${proxy.password}`;
                if (proxy.tls?.server_name) {
                    surgeProxy += `, sni=${proxy.tls.server_name}`;
                }
                if (proxy.tls?.insecure) {
                    surgeProxy += ', skip-cert-verify=true';
                }
                if (proxy.tls?.alpn) {
                    surgeProxy += `, alpn=${proxy.tls.alpn.join(',')}`;
                }
                if (proxy.transport?.type === 'ws') {
                    surgeProxy += `, ws=true, ws-path=${proxy.transport.path}`;
                    if (proxy.transport.headers) {
                        surgeProxy += `, ws-headers=Host:${proxy.transport.headers.host}`;
                    }
                } else if (proxy.transport?.type === 'grpc') {
                    surgeProxy += `, grpc-service-name=${proxy.transport.service_name}`;
                }
                break;
            case 'hysteria2':
                surgeProxy = `${proxy.tag} = hysteria2, ${proxy.server}, ${proxy.server_port}, password=${proxy.password}`;
                if (proxy.tls?.server_name) {
                    surgeProxy += `, sni=${proxy.tls.server_name}`;
                }
                if (proxy.tls?.insecure) {
                    surgeProxy += ', skip-cert-verify=true';
                }
                if (proxy.tls?.alpn) {
                    surgeProxy += `, alpn=${proxy.tls.alpn.join(',')}`;
                }
                break;
            case 'tuic':
                surgeProxy = `${proxy.tag} = tuic, ${proxy.server}, ${proxy.server_port}, password=${proxy.password}, uuid=${proxy.uuid}`;
                if (proxy.tls?.server_name) {
                    surgeProxy += `, sni=${proxy.tls.server_name}`;
                }
                if (proxy.tls?.alpn) {
                    surgeProxy += `, alpn=${proxy.tls.alpn.join(',')}`;
                }
                if (proxy.tls?.insecure) {
                    surgeProxy += ', skip-cert-verify=true';
                }
                if (proxy.congestion_control) {
                    surgeProxy += `, congestion-controller=${proxy.congestion_control}`;
                }
                if (proxy.udp_relay_mode) {
                    surgeProxy += `, udp-relay-mode=${proxy.udp_relay_mode}`;
                }
                break;
            case 'socks':
            case 'socks5': {
                const surgeType = proxy.tls?.enabled ? 'socks5-tls' : 'socks5';
                surgeProxy = `${proxy.tag} = ${surgeType}, ${proxy.server}, ${proxy.server_port}`;
                if (proxy.username !== undefined && proxy.username !== '') {
                    surgeProxy += `, ${proxy.username}, ${proxy.password || ''}`;
                }
                if (proxy.tls?.enabled) {
                    if (proxy.tls.server_name) surgeProxy += `, sni=${proxy.tls.server_name}`;
                    if (proxy.tls.insecure) surgeProxy += ', skip-cert-verify=true';
                }
                if (proxy.udp !== undefined) {
                    surgeProxy += `, udp-relay=${proxy.udp ? 'true' : 'false'}`;
                }
                break;
            }
            case 'http': {
                const surgeType = proxy.tls?.enabled ? 'https' : 'http';
                surgeProxy = `${proxy.tag} = ${surgeType}, ${proxy.server}, ${proxy.server_port}`;
                if (proxy.username !== undefined && proxy.username !== '') {
                    surgeProxy += `, ${proxy.username}, ${proxy.password || ''}`;
                }
                if (proxy.tls?.enabled) {
                    if (proxy.tls.server_name) surgeProxy += `, sni=${proxy.tls.server_name}`;
                    if (proxy.tls.insecure) surgeProxy += ', skip-cert-verify=true';
                }
                break;
            }
            case 'snell':
                surgeProxy = `${proxy.tag} = snell, ${proxy.server}, ${proxy.server_port}, psk=${proxy.psk}`;
                if (proxy.version) surgeProxy += `, version=${proxy.version}`;
                if (proxy.obfs_opts?.mode) {
                    surgeProxy += `, obfs=${proxy.obfs_opts.mode}`;
                    if (proxy.obfs_opts.host) surgeProxy += `, obfs-host=${proxy.obfs_opts.host}`;
                }
                if (proxy.tfo !== undefined) surgeProxy += `, tfo=${proxy.tfo ? 'true' : 'false'}`;
                if (proxy.reuse !== undefined) surgeProxy += `, reuse=${proxy.reuse ? 'true' : 'false'}`;
                break;
            default:
                this.skippedUnsupportedProtocols = this.skippedUnsupportedProtocols || [];
                this.skippedUnsupportedProtocols.push(`${proxy.tag} (${proxy.type})`);
                surgeProxy = `# ${proxy.tag} - Unsupported proxy type: ${proxy.type}`;
        }
        if (typeof surgeProxy === 'string' && !surgeProxy.trimStart().startsWith('#')) {
            const dialer = String(proxy?.['dialer-proxy'] || proxy?.detour || '').trim();
            if (dialer && dialer !== proxy.tag) {
                surgeProxy += `, underlying-proxy=${dialer}`;
            }
        }
        return surgeProxy;
    }

    addProxyToConfig(proxy) {
        this.config.proxies = this.config.proxies || [];
        addProxyWithDedup(this.config.proxies, proxy, {
            getName: (item) => this.getProxyName(item),
            setName: (value, name) => {
                const equalsPos = typeof value === 'string' ? value.indexOf('=') : -1;
                if (equalsPos > 0) {
                    return `${name}${value.substring(equalsPos)}`;
                }
                return value;
            },
            isSame: (existing, incoming) => {
                if (typeof existing !== 'string' || typeof incoming !== 'string') return false;
                const existingSuffix = existing.substring(existing.indexOf('='));
                const incomingSuffix = incoming.substring(incoming.indexOf('='));
                return existingSuffix === incomingSuffix;
            },
            dedupe: this.filterOptions?.dedupe !== false
        });
    }

    hasProxyGroup(name) {
        const target = typeof name === 'string' ? name.trim() : name;
        if (!target) return false;
        return (this.config['proxy-groups'] || []).some(group => {
            // Handle both Surge string format and Clash object format
            let existing;
            if (typeof group === 'string') {
                existing = this.getProxyName(group)?.trim();
            } else if (group && typeof group === 'object') {
                existing = (group.name || '').trim();
            }
            return existing === target;
        });
    }

    /**
     * Get group name from either string or object format
     * @param {string|object} group - Surge string or Clash object format group
     * @returns {string|undefined}
     */
    getGroupName(group) {
        if (typeof group === 'string') {
            return this.getProxyName(group);
        } else if (group && typeof group === 'object') {
            return group.name;
        }
        return undefined;
    }

    /**
     * Convert Clash object-format proxy-group to Surge string format
     * @param {object} group - Clash format group {name, type, proxies, url?, interval?}
     * @returns {string} - Surge format string like "Name = type, proxy1, proxy2, url=..., interval=..."
     */
    convertObjectGroupToSurgeString(group) {
        if (!group || !group.name || !group.type) {
            return null;
        }

        const name = group.name;
        const type = group.type === 'url-test' ? 'url-test' : 'select';
        const proxies = Array.isArray(group.proxies) ? group.proxies : [];

        let result = `${name} = ${type}`;
        if (proxies.length > 0) {
            result += `, ${proxies.join(', ')}`;
        }

        // Add url-test specific fields
        if (type === 'url-test') {
            if (group.url) {
                result += `, url=${group.url}`;
            } else {
                result += ', url=http://www.gstatic.com/generate_204';
            }
            if (group.interval) {
                result += `, interval=${group.interval}`;
            } else {
                result += ', interval=300';
            }
        }

        return result;
    }

    createProxyGroup(name, type, options = [], extraConfig = '') {
        const sanitized = this.sanitizeOptions(options);
        const optionsPart = sanitized.length > 0 ? `, ${sanitized.join(', ')}` : '';
        return `${name} = ${type}${optionsPart}${extraConfig}`;
    }

    sanitizeOptions(options = []) {
        return uniqueNames(options);
    }

    buildNodeSelectOptions(proxyList = []) {
        return buildNodeSelectMembers({
            proxyList,
            translator: this.t,
            groupByCountry: false,
            manualGroupName: this.manualGroupName,
            countryGroupNames: this.countryGroupNames,
            includeAutoSelect: this.includeAutoSelect
        });
    }

    buildAggregatedOptions(proxyList = []) {
        return buildSelectorMembers({
            proxyList,
            translator: this.t,
            groupByCountry: this.groupByCountry,
            manualGroupName: this.manualGroupName,
            countryGroupNames: this.countryGroupNames,
            includeAutoSelect: this.includeAutoSelect
        });
    }

    addAutoSelectGroup(proxyList) {
        if (!this.includeAutoSelect) return;
        this.config['proxy-groups'] = this.config['proxy-groups'] || [];
        const name = this.t('outboundNames.Auto Select');
        if (this.hasProxyGroup(name)) return;
        this.config['proxy-groups'].push(
            this.createProxyGroup(
                name,
                'url-test',
                this.sanitizeOptions(proxyList),
                ', url=http://www.gstatic.com/generate_204, interval=300'
            )
        );
    }

    addNodeSelectGroup(proxyList) {
        const options = this.buildNodeSelectOptions(proxyList);
        if (this.hasProxyGroup(this.t('outboundNames.Node Select'))) return;
        this.config['proxy-groups'].push(
            this.createProxyGroup(this.t('outboundNames.Node Select'), 'select', options)
        );
    }

    addOutboundGroups(outbounds, proxyList) {
        outbounds.forEach(outbound => {
            if (outbound !== this.t('outboundNames.Node Select')) {
                let options = this.buildAggregatedOptions(proxyList);
                const name = this.t(`outboundNames.${outbound}`);
                if (this.hasProxyGroup(name)) {
                    return;
                }
                // For rules that should default to DIRECT, move DIRECT to the front
                if (DIRECT_DEFAULT_RULES.has(outbound)) {
                    options = ['DIRECT', ...options.filter(p => p !== 'DIRECT')];
                }
                this.config['proxy-groups'].push(
                    this.createProxyGroup(name, 'select', options)
                );
            }
        });
    }

    addCustomRuleGroups(proxyList) {
        if (Array.isArray(this.customRules)) {
            this.customRules.forEach(rule => {
                if (this.hasProxyGroup(rule.name)) return;
                const options = buildCustomRuleMembers({
                    proxyList,
                    translator: this.t,
                    manualGroupName: this.manualGroupName,
                    includeAutoSelect: this.includeAutoSelect
                });
                this.config['proxy-groups'].push(
                    this.createProxyGroup(rule.name, 'select', options)
                );
            });
        }
    }

    addFallBackGroup(proxyList) {
        const options = this.buildAggregatedOptions(proxyList);
        if (this.hasProxyGroup(this.t('outboundNames.Fall Back'))) return;
        this.config['proxy-groups'].push(
            this.createProxyGroup(this.t('outboundNames.Fall Back'), 'select', options)
        );
    }

    addCountryGroups() {
        const proxies = this.getValidProxies();
        const countryGroups = groupProxiesByCountry(proxies, {
            getName: proxy => this.getProxyName(proxy)
        });

        const existing = new Set((this.config['proxy-groups'] || [])
            .map(g => this.getGroupName(g)?.trim())
            .filter(Boolean));

        const manualProxyNames = proxies.map(p => this.getProxyName(p)).filter(Boolean);
        const manualGroupName = manualProxyNames.length > 0 ? this.t('outboundNames.Manual Switch') : null;
        if (manualGroupName) {
            const manualNorm = manualGroupName.trim();
            if (!existing.has(manualNorm)) {
                this.config['proxy-groups'].push(
                    this.createProxyGroup(manualGroupName, 'select', this.sanitizeOptions(manualProxyNames))
                );
                existing.add(manualNorm);
            }
        }

        const countryGroupNames = [];
        const countries = Object.keys(countryGroups).sort((a, b) => a.localeCompare(b));

        countries.forEach(country => {
            const { emoji, name, proxies } = countryGroups[country];
            const groupName = `${emoji} ${name}`;
            countryGroupNames.push(groupName);
            if (!existing.has(groupName.trim())) {
                this.config['proxy-groups'].push(
                    this.createProxyGroup(groupName, 'url-test', proxies, ', url=https://www.gstatic.com/generate_204, interval=300')
                );
                existing.add(groupName.trim());
            }
        });

        const nodeSelectGroupIndex = this.config['proxy-groups'].findIndex(g => this.getGroupName(g) === this.t('outboundNames.Node Select'));
        if (nodeSelectGroupIndex > -1) {
            const newOptions = buildNodeSelectMembers({
                proxyList: [],
                translator: this.t,
                groupByCountry: true,
                manualGroupName,
                countryGroupNames,
                includeAutoSelect: this.includeAutoSelect
            });
            const newGroup = this.createProxyGroup(this.t('outboundNames.Node Select'), 'select', newOptions);
            this.config['proxy-groups'][nodeSelectGroupIndex] = newGroup;
        }
        this.countryGroupNames = countryGroupNames;
        this.manualGroupName = manualGroupName;
    }

    pruneUnavailableChainedProxies() {
        if (!Array.isArray(this.config.proxies) || this.config.proxies.length === 0) return;

        const staticGroupNames = new Set(['DIRECT', 'REJECT']);
        const outbounds = this.getOutboundsList() || [];
        outbounds.forEach((outbound) => {
            const name = this.t(`outboundNames.${outbound}`);
            if (name) staticGroupNames.add(String(name).trim());
        });
        ['Node Select', 'Auto Select', 'Fall Back', 'Manual Switch'].forEach((key) => {
            const name = this.t(`outboundNames.${key}`);
            if (name) staticGroupNames.add(String(name).trim());
        });
        if (this.groupByCountry) {
            const countryGroups = groupProxiesByCountry(this.getValidProxies(), {
                getName: (proxy) => this.getProxyName(proxy)
            });
            Object.values(countryGroups).forEach(({ emoji, name }) => {
                if (name) staticGroupNames.add(`${emoji} ${name}`.trim());
            });
        }
        if (Array.isArray(this.customRules)) {
            this.customRules.forEach((rule) => {
                if (rule?.name) staticGroupNames.add(String(rule.name).trim());
            });
        }
        for (const group of (this.config['proxy-groups'] || [])) {
            const gName = this.getGroupName(group);
            if (gName) staticGroupNames.add(gName.trim());
        }
        for (const group of (this.pendingUserProxyGroups || [])) {
            if (group?.name) staticGroupNames.add(String(group.name).trim());
        }

        let changed = true;
        while (changed) {
            changed = false;
            const validNames = new Set(staticGroupNames);
            for (const pName of this.getProxyList()) {
                if (pName) validNames.add(pName.trim());
            }
            this.config.proxies = this.config.proxies.map((line) => {
                if (typeof line !== 'string' || line.trimStart().startsWith('#')) return line;
                const m = line.match(/,\s*underlying-proxy=([^,\r\n]+)/);
                const target = m ? m[1].trim() : '';
                if (target && !validNames.has(target)) {
                    changed = true;
                    const pName = this.getProxyName(line);
                    return `# ${pName}: Surge 未启用前置代理「${target}」，已安全跳过该链式节点`;
                }
                return line;
            });
        }
    }

    addSelectors() {
        this.pruneUnavailableChainedProxies();
        super.addSelectors();
    }

    formatConfig() {
        const rules = generateRules(this.selectedRules, this.customRules);
        let finalConfig = [];

        if (this.subscriptionUrl) {
            const intervalSeconds = this.updateIntervalHours ? this.updateIntervalHours * 3600 : 43200;
            finalConfig.push(`#!MANAGED-CONFIG ${this.subscriptionUrl} interval=${intervalSeconds} strict=false`);
            finalConfig.push('');  // 添加一个空行
        }

        finalConfig.push('[General]');
        if (this.config.general) {
            Object.entries(this.config.general).forEach(([key, value]) => {
                finalConfig.push(`${key} = ${value}`);
            });
        }

        if (this.config.replica) {
            finalConfig.push('\n[Replica]');
            Object.entries(this.config.replica).forEach(([key, value]) => {
                finalConfig.push(`${key} = ${value}`);
            });
        }

        finalConfig.push('\n[Proxy]');
        finalConfig.push('DIRECT = direct');
        if (Array.isArray(this.skippedUnsupportedProtocols) && this.skippedUnsupportedProtocols.length > 0) {
            finalConfig.push(`# SubSinker 客户端兼容保护：已自动跳过 ${this.skippedUnsupportedProtocols.length} 个 Surge 不支持的协议节点`);
        }
        if (this.config.proxies) {
            finalConfig.push(...this.config.proxies);
        }

        finalConfig.push('\n[Proxy Group]');
        if (this.config['proxy-groups']) {
            // Convert object-format groups to Surge string format
            const groupStrings = this.config['proxy-groups'].map(group => {
                if (typeof group === 'string') {
                    return group;
                } else if (group && typeof group === 'object') {
                    return this.convertObjectGroupToSurgeString(group);
                }
                return null;
            }).filter(g => g != null);
            finalConfig.push(...groupStrings);
        }

        finalConfig.push('\n[Rule]');

        // Rule-Set & Domain Rules & IP Rules:  To reduce DNS leaks and unnecessary DNS queries,
        // domain & non-IP rules must precede IP rules

        rules.filter(rule => Array.isArray(rule.src_ip_cidr) && rule.src_ip_cidr.length > 0).map(rule => {
            rule.src_ip_cidr.forEach(cidr => {
                const value = typeof cidr === 'string' ? cidr.trim() : cidr;
                if (!value) return;

                const safeValue = typeof value === 'string' ? value.replace(/[\r\n]+/g, '').trim() : value;
                if (!safeValue) return;

                // Surge supports SRC-IP (single IP). Best-effort: downgrade /32 CIDR to SRC-IP.
                if (typeof safeValue === 'string' && safeValue.endsWith('/32')) {
                    finalConfig.push(`SRC-IP,${safeValue.slice(0, -3)},${this.t('outboundNames.' + rule.outbound)}`);
                } else if (typeof safeValue === 'string' && !safeValue.includes('/')) {
                    finalConfig.push(`SRC-IP,${safeValue},${this.t('outboundNames.' + rule.outbound)}`);
                } else if (typeof safeValue === 'string' && safeValue.includes('/')) {
                    finalConfig.push(`# SRC-IP-CIDR not supported by Surge, skipped: ${safeValue}`);
                }
            });
        });

        rules.filter(rule => !!rule.domain_suffix).map(rule => {
            rule.domain_suffix.forEach(suffix => {
                finalConfig.push(`DOMAIN-SUFFIX,${suffix},${this.t('outboundNames.' + rule.outbound)}`);
            });
        });

        rules.filter(rule => !!rule.domain_keyword).map(rule => {
            rule.domain_keyword.forEach(keyword => {
                finalConfig.push(`DOMAIN-KEYWORD,${keyword},${this.t('outboundNames.' + rule.outbound)}`);
            });
        });

        const { surgeSite: surgeSiteBaseUrl, surgeIp: surgeIpBaseUrl } = resolveRuleSetBaseUrls(this.rulesetMirror);
        rules.filter(rule => rule.site_rules[0] !== '').map(rule => {
            rule.site_rules.forEach(site => {
                finalConfig.push(`RULE-SET,${surgeSiteBaseUrl}${site}.conf,${this.t('outboundNames.' + rule.outbound)}`);
            });
        });

        rules.filter(rule => rule.ip_rules[0] !== '').map(rule => {
            rule.ip_rules.forEach(ip => {
                finalConfig.push(`RULE-SET,${surgeIpBaseUrl}${ip}.txt,${this.t('outboundNames.' + rule.outbound)},no-resolve`);
            });
        });

        rules.filter(rule => !!rule.ip_cidr).map(rule => {
            rule.ip_cidr.forEach(cidr => {
                finalConfig.push(`IP-CIDR,${cidr},${this.t('outboundNames.' + rule.outbound)},no-resolve`);
            });
        });

        finalConfig.push('FINAL,' + this.t('outboundNames.Fall Back'));

        return finalConfig.join('\n');
    }

    getCurrentUrl() {
        try {
            if (typeof self !== 'undefined' && self.location) {
                return self.location.href;
            }
            return null;
        } catch (error) {
            console.error('Error getting current URL:', error);
            return null;
        }
    }
}
