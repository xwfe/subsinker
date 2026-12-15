import { ProxyParser } from '../parsers/index.js';
import { createStableProviderName, deepCopy, tryDecodeSubscriptionLines, decodeBase64 } from '../utils.js';
import { createTranslator } from '../i18n/index.js';
import { generateRules, getOutbounds, PREDEFINED_RULE_SETS } from '../config/index.js';
import { deduplicateProxies, isValidProxyNode } from './helpers/proxyHelpers.js';

export class BaseConfigBuilder {
    constructor(inputString, baseConfig, lang, userAgent, groupByCountry = false, includeAutoSelect = true, expandProviders = false) {
        this.inputString = inputString;
        this.config = deepCopy(baseConfig);
        this.customRules = [];
        this.selectedRules = [];
        this.t = createTranslator(lang);
        this.userAgent = userAgent;
        this.appliedOverrideKeys = new Set();
        this.groupByCountry = groupByCountry;
        this.includeAutoSelect = includeAutoSelect;
        this.expandProviders = expandProviders;
        this.providerUrls = [];  // URLs to use as providers (auto-sync)
        this.providerNodeNames = [];  // node names from provider subscriptions, for country enumeration only
        this.autoProviderDescriptors = undefined;
        this.subscriptionUserinfo = undefined;
    }

    async build() {
        const customItems = await this.parseCustomItems();
        this.addCustomItems(customItems);
        this.addSelectors();
        return this.formatConfig();
    }

    async parseRemoteSubscriptionUrl(trimmedUrl, parsedItems) {
        const { fetchSubscriptionWithFormat } = await import('../parsers/subscription/httpSubscriptionFetcher.js');
        const { parseSubscriptionContent } = await import('../parsers/subscription/subscriptionContentParser.js');
        const { splitMixedInput, parseLocalSegment } = await import('../parsers/mixedInputParser.js');

        try {
            const fetchResult = await fetchSubscriptionWithFormat(trimmedUrl, this.userAgent);
            if (!fetchResult) return;

            const { content, format, url: originalUrl, subscriptionUserinfo } = fetchResult;
            if (subscriptionUserinfo && !this.subscriptionUserinfo) {
                this.subscriptionUserinfo = subscriptionUserinfo;
            }

            if (!this.expandProviders && this.isCompatibleProviderFormat(format)) {
                this.providerUrls.push(originalUrl);
                await this.collectProviderNodeNames(content);
                return;
            }

            const result = parseSubscriptionContent(content);
            if (result && typeof result === 'object' && (result.type === 'yamlConfig' || result.type === 'singboxConfig' || result.type === 'surgeConfig')) {
                if (result.config) {
                    this.applyConfigOverrides(result.config);
                }
                if (Array.isArray(result.proxies)) {
                    result.proxies.forEach(proxy => {
                        if (proxy && typeof proxy === 'object' && proxy.tag) {
                            parsedItems.push(proxy);
                        }
                    });
                }
                return;
            }

            const remoteSegments = splitMixedInput(content);
            for (const seg of remoteSegments) {
                if (seg.kind === 'remote') continue;
                const localRes = await parseLocalSegment(seg, this.userAgent);
                if (localRes.config) this.applyConfigOverrides(localRes.config);
                parsedItems.push(...localRes.proxies);
            }
        } catch (error) {
            console.error('Error processing HTTP subscription:', error);
        }
    }

    sanitizeParsedProxies(items = []) {
        const valid = items.filter(item => item && item.tag && isValidProxyNode(item));
        return deduplicateProxies(valid).proxies;
    }

    async parseCustomItems() {
        const input = this.inputString || '';
        const parsedItems = [];

        const { parseSubscriptionContent } = await import('../parsers/subscription/subscriptionContentParser.js');
        const { splitMixedInput, parseLocalSegment } = await import('../parsers/mixedInputParser.js');

        // Try to parse the entire input as a single config document first
        const directResult = parseSubscriptionContent(input);
        if (directResult && typeof directResult === 'object' && directResult.type) {
            if (directResult.config) {
                this.applyConfigOverrides(directResult.config);
            }
            if (Array.isArray(directResult.proxies)) {
                for (const proxy of directResult.proxies) {
                    if (proxy && proxy.tag) {
                        parsedItems.push(proxy);
                    }
                }
                const cleaned = this.sanitizeParsedProxies(parsedItems);
                if (cleaned.length > 0 || directResult.proxies.length === 0) return cleaned;
            }
        }

        // Check whole-input Base64 encoded config document
        const compactBase64 = input.replace(/[\r\n\s]/g, '');
        const isBase64Like = compactBase64.length > 0 && /^[A-Za-z0-9+/_-]+={0,2}$/.test(compactBase64) && compactBase64.length % 4 !== 1;
        if (isBase64Like && !input.includes('://')) {
            try {
                const normalizedB64 = compactBase64.replace(/-/g, '+').replace(/_/g, '/');
                const paddedB64 = normalizedB64 + '='.repeat((4 - (normalizedB64.length % 4)) % 4);
                const decodedWhole = decodeBase64(paddedB64);
                if (typeof decodedWhole === 'string') {
                    const decodedResult = parseSubscriptionContent(decodedWhole);
                    if (decodedResult && typeof decodedResult === 'object' && decodedResult.type) {
                        if (decodedResult.config) {
                            this.applyConfigOverrides(decodedResult.config);
                        }
                        if (Array.isArray(decodedResult.proxies)) {
                            for (const proxy of decodedResult.proxies) {
                                if (proxy && proxy.tag) {
                                    parsedItems.push(proxy);
                                }
                            }
                            const cleaned = this.sanitizeParsedProxies(parsedItems);
                            if (cleaned.length > 0 || decodedResult.proxies.length === 0) return cleaned;
                        }
                    }
                }
            } catch (_) { }
        }

        // Heterogeneous multi-source parsing across remote URLs, URIs, YAML/JSON snippets, Surge lines, and Base64 blocks
        const segments = splitMixedInput(input);
        for (const segment of segments) {
            if (segment.kind === 'remote') {
                await this.parseRemoteSubscriptionUrl(segment.raw, parsedItems);
                continue;
            }

            const { proxies, config, nestedRemoteUrls } = await parseLocalSegment(segment, this.userAgent);
            if (config) {
                this.applyConfigOverrides(config);
            }
            if (Array.isArray(proxies) && proxies.length > 0) {
                parsedItems.push(...proxies);
            }
            if (Array.isArray(nestedRemoteUrls) && nestedRemoteUrls.length > 0) {
                for (const remoteUrl of nestedRemoteUrls) {
                    await this.parseRemoteSubscriptionUrl(remoteUrl, parsedItems);
                }
            }
        }

        return this.sanitizeParsedProxies(parsedItems);
    }

    /**
     * Check if subscription format is compatible for use as a provider
     * Override in child classes to enable provider support
     * @param {'clash'|'singbox'|'unknown'} format - Detected subscription format
     * @returns {boolean} - True if format can be used as provider
     */
    isCompatibleProviderFormat(format) {
        return false;  // Default: no provider support
    }

    /**
     * Extract node names from an already-fetched provider subscription.
     * Names are only used to enumerate countries for group filters; the nodes
     * themselves stay remote. Best-effort: provider mode must not fail here.
     */
    async collectProviderNodeNames(content) {
        try {
            const { parseSubscriptionContent } = await import('../parsers/subscription/subscriptionContentParser.js');
            const result = parseSubscriptionContent(content);
            const proxies = Array.isArray(result?.proxies) ? result.proxies : [];
            proxies.forEach(proxy => {
                const name = proxy?.tag ?? proxy?.name;
                if (typeof name === 'string' && name.trim()) {
                    this.providerNodeNames.push(name.trim());
                }
            });
        } catch (_) { }
    }

    getAutoProviderDescriptors(reservedNames = []) {
        if (this.autoProviderDescriptors) {
            return this.autoProviderDescriptors;
        }

        const usedNames = new Set(reservedNames);
        const providerNamesByUrl = new Map();
        const descriptors = [];

        for (const url of this.providerUrls) {
            if (typeof url !== 'string' || url.trim() === '') {
                throw new Error('Provider URL must be a non-empty string');
            }

            const normalizedUrl = url.trim();
            if (providerNamesByUrl.has(normalizedUrl)) {
                continue;
            }

            const baseName = createStableProviderName(normalizedUrl);
            let name = baseName;
            let suffix = 2;

            while (usedNames.has(name)) {
                name = `${baseName}_${suffix}`;
                suffix += 1;
            }

            usedNames.add(name);
            providerNamesByUrl.set(normalizedUrl, name);
            descriptors.push({ name, url: normalizedUrl });
        }

        this.autoProviderDescriptors = descriptors;
        return descriptors;
    }

    applyConfigOverrides(overrides) {
        if (!overrides || typeof overrides !== 'object') {
            return;
        }

        // Block keys that are handled specially:
        // - 'proxies': handled by dedicated parser
        // - 'rules', 'rule-providers': generated by our own logic
        // - 'proxy-groups': stored for later intelligent merge (not direct override)
        const blacklistedKeys = new Set(['proxies', 'rules', 'rule-providers', 'proxy-groups']);

        Object.entries(overrides).forEach(([key, value]) => {
            if (blacklistedKeys.has(key)) {
                return;
            }
            if (value === undefined) {
                delete this.config[key];
                this.appliedOverrideKeys.add(key);
            } else if (key === 'dns' && typeof value === 'object' && !Array.isArray(value)) {
                // Special handling for dns object - merge array fields instead of overwriting
                this.config[key] = this.mergeDnsConfig(this.config[key], value);
                this.appliedOverrideKeys.add(key);
            } else {
                this.config[key] = deepCopy(value);
                this.appliedOverrideKeys.add(key);
            }
        });

        // Store user proxy-groups for later merge (after system groups are created)
        if (Array.isArray(overrides['proxy-groups'])) {
            this.pendingUserProxyGroups = this.pendingUserProxyGroups || [];
            this.pendingUserProxyGroups.push(...overrides['proxy-groups']);
        }
    }

    /**
     * Merge DNS configuration with intelligent array merging
     * Arrays like nameserver, fallback, fake-ip-filter are merged instead of overwritten
     * @param {object} existing - Existing DNS config
     * @param {object} incoming - Incoming DNS config to merge
     * @returns {object} - Merged DNS config
     */
    mergeDnsConfig(existing, incoming) {
        if (!existing || typeof existing !== 'object') {
            return deepCopy(incoming);
        }

        const result = deepCopy(existing);
        // Array fields that should be merged instead of overwritten
        const mergeableArrayKeys = new Set(['nameserver', 'fallback', 'fake-ip-filter']);

        Object.entries(incoming).forEach(([key, value]) => {
            if (mergeableArrayKeys.has(key) && Array.isArray(value)) {
                if (Array.isArray(result[key])) {
                    // Merge arrays and deduplicate
                    result[key] = [...new Set([...result[key], ...value])];
                } else {
                    result[key] = deepCopy(value);
                }
            } else if (key === 'nameserver-policy' && typeof value === 'object' && !Array.isArray(value)) {
                // Merge nameserver-policy object
                result[key] = { ...(result[key] || {}), ...deepCopy(value) };
            } else {
                result[key] = deepCopy(value);
            }
        });

        return result;
    }

    hasConfigOverride(key) {
        return this.appliedOverrideKeys?.has(key);
    }

    getSubscriptionUserinfo() {
        return this.subscriptionUserinfo;
    }

    getOutboundsList() {
        let outbounds;
        if (typeof this.selectedRules === 'string' && PREDEFINED_RULE_SETS[this.selectedRules]) {
            outbounds = getOutbounds(PREDEFINED_RULE_SETS[this.selectedRules]);
        } else if (this.selectedRules && Object.keys(this.selectedRules).length > 0) {
            outbounds = getOutbounds(this.selectedRules);
        } else {
            outbounds = getOutbounds(PREDEFINED_RULE_SETS.minimal);
        }
        return outbounds;
    }

    getProxyList() {
        return this.getProxies().map(proxy => this.getProxyName(proxy));
    }

    getProxies() {
        throw new Error('getProxies must be implemented in child class');
    }

    getProxyName(proxy) {
        throw new Error('getProxyName must be implemented in child class');
    }

    convertProxy(proxy) {
        throw new Error('convertProxy must be implemented in child class');
    }

    addProxyToConfig(proxy) {
        throw new Error('addProxyToConfig must be implemented in child class');
    }

    addAutoSelectGroup(proxyList) {
        throw new Error('addAutoSelectGroup must be implemented in child class');
    }

    addNodeSelectGroup(proxyList) {
        throw new Error('addNodeSelectGroup must be implemented in child class');
    }

    addOutboundGroups(outbounds, proxyList) {
        throw new Error('addOutboundGroups must be implemented in child class');
    }

    addCustomRuleGroups(proxyList) {
        throw new Error('addCustomRuleGroups must be implemented in child class');
    }

    addFallBackGroup(proxyList) {
        throw new Error('addFallBackGroup must be implemented in child class');
    }

    addCountryGroups() {
        throw new Error('addCountryGroups must be implemented in child class');
    }

    addCustomItems(customItems) {
        const validItems = deduplicateProxies(
            (customItems || []).filter(item => item?.tag && isValidProxyNode(item))
        ).proxies;
        validItems.forEach(item => {
            const convertedProxy = this.convertProxy(item);
            if (convertedProxy) {
                this.addProxyToConfig(convertedProxy);
            }
        });
    }

    addSelectors() {
        const outbounds = this.getOutboundsList();
        const proxyList = this.getProxyList();

        this.addAutoSelectGroup(proxyList);
        this.addNodeSelectGroup(proxyList);
        if (this.groupByCountry) {
            this.addCountryGroups();
        }
        this.addOutboundGroups(outbounds, proxyList);
        this.addCustomRuleGroups(proxyList);
        this.addFallBackGroup(proxyList);

        // Merge user-defined proxy-groups after system groups are created
        if (this.pendingUserProxyGroups && this.pendingUserProxyGroups.length > 0) {
            this.mergeUserProxyGroups(this.pendingUserProxyGroups);
        }
    }

    /**
     * Merge user-defined proxy groups with system-generated ones
     * Override in child classes to implement format-specific merge logic
     * @param {Array} userGroups - User-defined proxy groups
     */
    mergeUserProxyGroups(userGroups) {
        // Default: no-op. Child classes implement format-specific merge.
    }

    generateRules() {
        return generateRules(this.selectedRules, this.customRules);
    }

    formatConfig() {
        throw new Error('formatConfig must be implemented in child class');
    }
}
