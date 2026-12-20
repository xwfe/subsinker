import { createStableProviderName, deepCopy, decodeBase64 } from '../utils.js';
import { stripCommentsPreservingLines } from '../utils/commentProcessor.js';
import {
    DEFAULT_UPSTREAM_USER_AGENT,
    applyNodeNamingTransforms,
    applyPerSourceTransforms,
    extractSourceDirectivesByLine,
    hasPerSourceTransformDirectives,
    resolveUpstreamUserAgent
} from '../parsers/sourceDirectives.js';
import { createTranslator } from '../i18n/index.js';
import { generateRules, getOutbounds, PREDEFINED_RULE_SETS } from '../config/index.js';
import { deduplicateProxies, filterProxiesByOptions, isValidProxyNode } from './helpers/proxyHelpers.js';
import { aggregateSubscriptionUserinfos } from '../utils/subscriptionUserinfo.js';
import { normalizeRulesetMirror } from '../config/index.js';

export class BaseConfigBuilder {
    constructor(inputString, baseConfig, lang, userAgent, groupByCountry = false, includeAutoSelect = true, expandProviders = false) {
        this.inputString = inputString;
        this.config = deepCopy(baseConfig);
        this.customRules = [];
        this.selectedRules = [];
        this.t = createTranslator(lang || 'zh-CN');
        this.userAgent = userAgent;
        this.upstreamUserAgent = undefined;
        this.appliedOverrideKeys = new Set();
        this.groupByCountry = groupByCountry;
        this.includeAutoSelect = includeAutoSelect;
        this.expandProviders = expandProviders;
        this.filterOptions = {
            dedupe: true,
            filterInfoNodes: false,
            exclude: '',
            replace: '',
            rename: ''
        };
        this._lastSanitizedCustomItems = null;
        this.providerUrls = [];
        this.providerDirectivesByUrl = new Map();
        this.providerNodeNames = [];
        this.autoProviderDescriptors = undefined;
        this.subscriptionUserinfo = undefined;
        this.collectedSubscriptionUserinfos = [];
        this.rulesetMirror = 'gh-proxy';
    }

    setUpstreamUserAgent(upstreamUa) {
        this.upstreamUserAgent = upstreamUa;
        return this;
    }

    setRulesetMirror(mirror) {
        this.rulesetMirror = normalizeRulesetMirror(mirror);
        return this;
    }

    getEffectiveUpstreamUserAgent(directives = null) {
        const baseUa = this.upstreamUserAgent !== undefined ? this.upstreamUserAgent : this.userAgent;
        return resolveUpstreamUserAgent({
            sourceDirectives: directives,
            explicitUa: baseUa,
            fallbackUa: DEFAULT_UPSTREAM_USER_AGENT
        });
    }

    supportsDirectProviderPassthrough() {
        return false;
    }

    setFilterOptions({ dedupe = true, filterInfoNodes = false, exclude = '', replace = '', rename = '' } = {}) {
        this.filterOptions = {
            dedupe: dedupe !== false,
            filterInfoNodes: Boolean(filterInfoNodes),
            exclude: typeof exclude === 'string' ? exclude.trim() : '',
            replace: typeof replace === 'string' ? replace : '',
            rename: typeof rename === 'string' ? rename.trim() : ''
        };
        return this;
    }

    hasActiveNodeFilter() {
        return Boolean(
            this.filterOptions?.filterInfoNodes ||
            this.filterOptions?.exclude ||
            this.filterOptions?.replace ||
            this.filterOptions?.rename
        );
    }

    async build() {
        const customItems = await this.parseCustomItems();
        this.addCustomItems(customItems);
        this.addSelectors();
        return this.formatConfig();
    }

    registerProviderUrl(url, directives = null) {
        const normalized = typeof url === 'string' ? url.trim() : '';
        if (!normalized) return;
        this.providerUrls.push(normalized);
        if (directives) {
            this.providerDirectivesByUrl.set(normalized, directives);
        }
    }

    async parseRemoteSubscriptionUrl(trimmedUrl, parsedItems, directives = null) {
        const { fetchSubscriptionWithFormat, isSafeRemoteSubscriptionUrl } = await import('../parsers/subscription/httpSubscriptionFetcher.js');
        const { parseSubscriptionContent } = await import('../parsers/subscription/subscriptionContentParser.js');
        const { splitMixedInput, parseLocalSegment } = await import('../parsers/mixedInputParser.js');
        const { expandNestedClashProviders, tryLoadClashYamlWithProviders } = await import('../parsers/subscription/nestedProviderExpander.js');

        try {
            const sourceUa = this.getEffectiveUpstreamUserAgent(directives);
            const fetchOpts = {};
            if (directives?.headers && Object.keys(directives.headers).length > 0) {
                fetchOpts.headers = directives.headers;
            }
            if (directives?.redirect === 'manual') {
                fetchOpts.redirect = 'manual';
            }

            const fetchResult = Object.keys(fetchOpts).length > 0
                ? await fetchSubscriptionWithFormat(trimmedUrl, sourceUa, fetchOpts)
                : await fetchSubscriptionWithFormat(trimmedUrl, sourceUa);

            const wantsDirectProvider = directives?.passthrough === 'provider' && this.supportsDirectProviderPassthrough();

            if (!fetchResult || fetchResult.errorReason) {
                if (wantsDirectProvider && isSafeRemoteSubscriptionUrl(trimmedUrl)) {
                    this.registerProviderUrl(trimmedUrl, directives);
                }
                return;
            }

            const { content, format, url: originalUrl, subscriptionUserinfo } = fetchResult;
            if (subscriptionUserinfo) {
                this.collectedSubscriptionUserinfos.push(subscriptionUserinfo);
                if (!this.subscriptionUserinfo) {
                    this.subscriptionUserinfo = subscriptionUserinfo;
                }
            }

            if (wantsDirectProvider) {
                this.registerProviderUrl(originalUrl || trimmedUrl, directives);
                if (format === 'clash') {
                    await this.collectProviderNodeNames(content);
                }
                return;
            }

            const hasNestedProvidersHint = format === 'clash' && content.includes('proxy-providers');
            const providerYamlDoc = hasNestedProvidersHint ? tryLoadClashYamlWithProviders(content) : null;
            const hasDirectClashProxies = !providerYamlDoc
                || (Array.isArray(providerYamlDoc.proxies) && providerYamlDoc.proxies.length > 0);

            // When dynamic node filtering or per-source transform (@prefix/@suffix/@include/@exclude/@expand-providers)
            // is active, or when an upstream Clash YAML is a provider-only shell (0 direct proxies), expand inline.
            if (!this.expandProviders
                && !directives?.expandProviders
                && hasDirectClashProxies
                && !this.hasActiveNodeFilter()
                && !hasPerSourceTransformDirectives(directives)
                && this.isCompatibleProviderFormat(format)) {
                this.registerProviderUrl(originalUrl, directives);
                await this.collectProviderNodeNames(content);
                return;
            }

            const sourceItems = [];
            const result = parseSubscriptionContent(content);
            if (result && typeof result === 'object' && (result.type === 'yamlConfig' || result.type === 'singboxConfig' || result.type === 'surgeConfig')) {
                if (result.config) {
                    this.applyConfigOverrides(result.config);
                }
                if (Array.isArray(result.proxies)) {
                    result.proxies.forEach(proxy => {
                        if (proxy && typeof proxy === 'object' && proxy.tag) {
                            sourceItems.push(proxy);
                        }
                    });
                }
            } else if (!providerYamlDoc) {
                const remoteSegments = splitMixedInput(content);
                for (const seg of remoteSegments) {
                    if (seg.kind === 'remote') continue;
                    const localRes = await parseLocalSegment(seg, sourceUa);
                    if (localRes.config) this.applyConfigOverrides(localRes.config);
                    sourceItems.push(...localRes.proxies);
                }
            }

            if (providerYamlDoc) {
                const nestedRes = await expandNestedClashProviders(providerYamlDoc, {
                    parentUrl: originalUrl || trimmedUrl,
                    userAgent: fetchResult.effectiveUa || sourceUa,
                    directives,
                    allowCrossOrigin: Boolean(this.expandProviders || directives?.expandProviders)
                });
                for (const ui of nestedRes.userinfos || []) {
                    this.collectedSubscriptionUserinfos.push(ui);
                    if (!this.subscriptionUserinfo) this.subscriptionUserinfo = ui;
                }
                for (const p of nestedRes.proxies || []) {
                    if (p && typeof p === 'object' && p.tag) {
                        sourceItems.push(p);
                    }
                }
            }

            const { proxies: transformed } = applyPerSourceTransforms(sourceItems, directives);
            parsedItems.push(...transformed);
        } catch (error) {
            console.error('处理远程订阅源时出错');
        }
    }

    sanitizeParsedProxies(items = []) {
        const valid = items.filter(item => item && item.tag && isValidProxyNode(item));
        const { proxies: filtered } = filterProxiesByOptions(valid, this.filterOptions);
        let cleaned = deduplicateProxies(filtered, { enabled: this.filterOptions.dedupe }).proxies;
        if (this.filterOptions?.replace || this.filterOptions?.rename) {
            cleaned = applyNodeNamingTransforms(cleaned, {
                replace: this.filterOptions.replace,
                rename: this.filterOptions.rename
            }).proxies;
        }
        this._lastSanitizedCustomItems = cleaned;
        return cleaned;
    }

    async parseCustomItems() {
        const input = this.inputString || '';
        const directiveIndex = extractSourceDirectivesByLine(input);
        const strippedInput = stripCommentsPreservingLines(input);
        const parsedItems = [];

        const { parseSubscriptionContent } = await import('../parsers/subscription/subscriptionContentParser.js');
        const { splitMixedInput, parseLocalSegment } = await import('../parsers/mixedInputParser.js');

        const rawLines = strippedInput.split(/\r?\n/);
        let firstLine = 1;
        let lastLine = rawLines.length;
        while (firstLine <= lastLine && !rawLines[firstLine - 1]?.trim()) firstLine++;
        while (lastLine >= firstLine && !rawLines[lastLine - 1]?.trim()) lastLine--;
        const docDirectives = directiveIndex.getForRange(firstLine, lastLine);

        const directResult = parseSubscriptionContent(strippedInput);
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
                const { proxies: transformed } = applyPerSourceTransforms(parsedItems, docDirectives);
                const cleaned = this.sanitizeParsedProxies(transformed);
                if (cleaned.length > 0 || directResult.proxies.length === 0) return cleaned;
            }
        }

        const compactBase64 = strippedInput.replace(/[\r\n\s]/g, '');
        const isBase64Like = compactBase64.length > 0 && /^[A-Za-z0-9+/_-]+={0,2}$/.test(compactBase64) && compactBase64.length % 4 !== 1;
        if (isBase64Like && !strippedInput.includes('://')) {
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
                            const { proxies: transformed } = applyPerSourceTransforms(parsedItems, docDirectives);
                            const cleaned = this.sanitizeParsedProxies(transformed);
                            if (cleaned.length > 0 || decodedResult.proxies.length === 0) return cleaned;
                        }
                    }
                }
            } catch (_) { }
        }

        const segments = splitMixedInput(input);
        for (const segment of segments) {
            const segDirectives = segment.directives || null;
            if (segment.kind === 'remote') {
                await this.parseRemoteSubscriptionUrl(segment.raw, parsedItems, segDirectives);
                continue;
            }

            const sourceUa = this.getEffectiveUpstreamUserAgent(segDirectives);
            const { proxies, config, nestedRemoteUrls } = await parseLocalSegment(segment, sourceUa);
            if (config) {
                this.applyConfigOverrides(config);
            }
            if (Array.isArray(proxies) && proxies.length > 0) {
                const { proxies: transformed } = applyPerSourceTransforms(proxies, segDirectives);
                parsedItems.push(...transformed);
            }
            if (Array.isArray(nestedRemoteUrls) && nestedRemoteUrls.length > 0) {
                for (const remoteUrl of nestedRemoteUrls) {
                    await this.parseRemoteSubscriptionUrl(remoteUrl, parsedItems, segDirectives);
                }
            }
        }

        return this.sanitizeParsedProxies(parsedItems);
    }

    isCompatibleProviderFormat(_format) {
        return false;
    }

    async collectProviderNodeNames(content) {
        try {
            const { parseSubscriptionContent } = await import('../parsers/subscription/subscriptionContentParser.js');
            const result = parseSubscriptionContent(content, { proxiesOnly: true });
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

        const blacklistedKeys = new Set(['proxies', 'rules', 'rule-providers', 'proxy-groups']);

        Object.entries(overrides).forEach(([key, value]) => {
            if (blacklistedKeys.has(key)) {
                return;
            }
            if (value === undefined) {
                delete this.config[key];
                this.appliedOverrideKeys.add(key);
            } else if (key === 'dns' && typeof value === 'object' && !Array.isArray(value)) {
                this.config[key] = this.mergeDnsConfig(this.config[key], value);
                this.appliedOverrideKeys.add(key);
            } else {
                this.config[key] = deepCopy(value);
                this.appliedOverrideKeys.add(key);
            }
        });

        if (Array.isArray(overrides['proxy-groups'])) {
            this.pendingUserProxyGroups = this.pendingUserProxyGroups || [];
            this.pendingUserProxyGroups.push(...overrides['proxy-groups']);
        }
    }

    mergeDnsConfig(existing, incoming) {
        if (!existing || typeof existing !== 'object') {
            return deepCopy(incoming);
        }

        const result = deepCopy(existing);
        const mergeableArrayKeys = new Set(['nameserver', 'fallback', 'fake-ip-filter']);

        Object.entries(incoming).forEach(([key, value]) => {
            if (mergeableArrayKeys.has(key) && Array.isArray(value)) {
                if (Array.isArray(result[key])) {
                    result[key] = [...new Set([...result[key], ...value])];
                } else {
                    result[key] = deepCopy(value);
                }
            } else if (key === 'nameserver-policy' && typeof value === 'object' && !Array.isArray(value)) {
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
        if (this.collectedSubscriptionUserinfos.length > 0) {
            return aggregateSubscriptionUserinfos(this.collectedSubscriptionUserinfos)?.header || this.subscriptionUserinfo;
        }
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
        let validItems;
        if (customItems && customItems === this._lastSanitizedCustomItems) {
            validItems = customItems;
        } else {
            const valid = (customItems || []).filter(item => item?.tag && isValidProxyNode(item));
            const { proxies: filtered } = filterProxiesByOptions(valid, this.filterOptions);
            validItems = deduplicateProxies(filtered, { enabled: this.filterOptions.dedupe }).proxies;
            if (this.filterOptions?.replace || this.filterOptions?.rename) {
                validItems = applyNodeNamingTransforms(validItems, {
                    replace: this.filterOptions.replace,
                    rename: this.filterOptions.rename
                }).proxies;
            }
        }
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

        if (this.pendingUserProxyGroups && this.pendingUserProxyGroups.length > 0) {
            this.mergeUserProxyGroups(this.pendingUserProxyGroups);
        }
    }

    mergeUserProxyGroups(_userGroups) {
        // Default: no-op.
    }

    generateRules() {
        return generateRules(this.selectedRules, this.customRules);
    }

    formatConfig() {
        throw new Error('formatConfig must be implemented in child class');
    }
}
