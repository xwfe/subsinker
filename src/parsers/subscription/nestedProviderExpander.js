import yaml from 'js-yaml';
import { decodeBase64 } from '../../utils.js';
import { convertYamlProxyToObject } from '../convertYamlProxyToObject.js';
import { splitMixedInput, parseLocalSegment } from '../mixedInputParser.js';
import { sanitizeCustomFetchHeaders } from '../sourceDirectives.js';
import { fetchSubscriptionWithFormat, isSafeRemoteSubscriptionUrl } from './httpSubscriptionFetcher.js';
import {
    parseSubscriptionContent,
    sliceClashYamlSections,
    stripNonStandardYamlCommentsFast
} from './subscriptionContentParser.js';

export const MAX_NESTED_PROVIDERS_PER_SOURCE = 8;

/**
 * Validate that an upstream nested `proxy-provider` URL is a safe public HTTPS domain
 * (rejects plain HTTP, embedded credentials, IP literals, localhost, and private/reserved ranges).
 */
export function isPublicHttpsProviderUrl(rawUrl) {
    if (!rawUrl || typeof rawUrl !== 'string') return false;
    try {
        const parsed = new URL(rawUrl.trim());
        if (parsed.protocol !== 'https:') return false;
        if (parsed.username || parsed.password) return false;
        const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
        if (!host || !host.includes('.') || /^[\d.]+$/.test(host) || host.includes(':')) {
            return false;
        }
        if (/(^|\.)(localhost|local|internal|test|invalid)$/.test(host)) {
            return false;
        }
        return isSafeRemoteSubscriptionUrl(parsed.toString());
    } catch {
        return false;
    }
}

export function isSameOriginHostname(urlA, urlB) {
    if (!urlA || !urlB) return false;
    try {
        const hostA = new URL(urlA).hostname.trim().toLowerCase();
        const hostB = new URL(urlB).hostname.trim().toLowerCase();
        return Boolean(hostA && hostA === hostB);
    } catch {
        return false;
    }
}

/**
 * Extract `proxy-providers` from a parsed Clash YAML object, prioritizing providers
 * actively referenced by `proxy-groups[].use`, followed by remaining declared entries.
 */
export function extractOrderedNestedProviders(yamlObj) {
    if (!yamlObj || typeof yamlObj !== 'object' || Array.isArray(yamlObj)) {
        return [];
    }
    const providersMap = yamlObj['proxy-providers'];
    if (!providersMap || typeof providersMap !== 'object' || Array.isArray(providersMap)) {
        return [];
    }

    const allKeys = Object.keys(providersMap);
    if (allKeys.length === 0) return [];

    const orderedKeys = [];
    const seen = new Set();
    const groups = Array.isArray(yamlObj['proxy-groups']) ? yamlObj['proxy-groups'] : [];
    for (const grp of groups) {
        if (!grp || !Array.isArray(grp.use)) continue;
        for (const usedName of grp.use) {
            const key = typeof usedName === 'string' ? usedName.trim() : '';
            if (key && Object.prototype.hasOwnProperty.call(providersMap, key) && !seen.has(key)) {
                seen.add(key);
                orderedKeys.push(key);
            }
        }
    }
    for (const key of allKeys) {
        if (!seen.has(key)) {
            seen.add(key);
            orderedKeys.push(key);
        }
    }

    const descriptors = [];
    for (const name of orderedKeys) {
        const spec = providersMap[name];
        if (!spec || typeof spec !== 'object' || Array.isArray(spec)) continue;
        const type = String(spec.type || 'http').trim().toLowerCase();
        if (type === 'inline') {
            const inlineList = Array.isArray(spec.payload)
                ? spec.payload
                : (Array.isArray(spec.proxies) ? spec.proxies : null);
            if (inlineList && inlineList.length > 0) {
                descriptors.push({ name, kind: 'inline', inlineList, spec });
            }
            continue;
        }
        if (type === 'http' && typeof spec.url === 'string' && spec.url.trim()) {
            descriptors.push({ name, kind: 'http', url: spec.url.trim(), spec });
        }
    }
    return descriptors;
}

function compileMihomoRegex(pattern) {
    if (!pattern || typeof pattern !== 'string') return null;
    let raw = pattern.trim();
    if (!raw || raw.length > 320) return null;
    // Strip Go/PCRE inline `(?i)` flag since we pass `'i'` to JS RegExp
    raw = raw.replace(/^\(\?i\)/i, '');
    if (!raw) return null;
    try {
        // Mihomo supports `(?i)HK|JP` or backtick-delimited patterns in some configs
        const re = new RegExp(raw, 'i');
        return (str) => re.test(str);
    } catch {
        return null;
    }
}

function extractProviderHeaderUaAndCustom(specHeader) {
    if (!specHeader || typeof specHeader !== 'object' || Array.isArray(specHeader)) {
        return { providerUa: '', providerHeaders: {} };
    }
    let providerUa = '';
    const rawPairs = {};
    for (const [k, v] of Object.entries(specHeader)) {
        const val = Array.isArray(v) ? (v[0] ?? '') : v;
        const strVal = typeof val === 'string' ? val.trim() : String(val ?? '').trim();
        if (!strVal) continue;
        if (k.toLowerCase() === 'user-agent') {
            providerUa = strVal;
        } else {
            rawPairs[k] = strVal;
        }
    }
    return {
        providerUa,
        providerHeaders: sanitizeCustomFetchHeaders(rawPairs)
    };
}

/**
 * Apply Mihomo `proxy-provider` `filter`, `exclude-filter`, and `override`
 * (`additional-prefix`, `additional-suffix`, `dialer-proxy`) to extracted child nodes.
 */
export function applyClashProviderSpecOverrides(items, spec, { targetShape = 'builder' } = {}) {
    if (!Array.isArray(items) || items.length === 0 || !spec || typeof spec !== 'object') {
        return Array.isArray(items) ? items : [];
    }

    const filterFn = compileMihomoRegex(spec.filter);
    const excludeFn = compileMihomoRegex(spec['exclude-filter']);
    const override = (spec.override && typeof spec.override === 'object' && !Array.isArray(spec.override))
        ? spec.override
        : null;
    const addPrefix = typeof override?.['additional-prefix'] === 'string' ? override['additional-prefix'] : '';
    const addSuffix = typeof override?.['additional-suffix'] === 'string' ? override['additional-suffix'] : '';
    const dialerProxy = typeof override?.['dialer-proxy'] === 'string' ? override['dialer-proxy'].trim() : '';

    if (!filterFn && !excludeFn && !addPrefix && !addSuffix && !dialerProxy) {
        return items;
    }

    const out = [];
    for (const item of items) {
        if (!item || typeof item !== 'object') continue;
        const rawName = String(targetShape === 'clash' ? (item.name ?? item.tag ?? '') : (item.tag ?? item.name ?? '')).trim();
        if (!rawName) continue;
        if (filterFn && !filterFn(rawName)) continue;
        if (excludeFn && excludeFn(rawName)) continue;

        let nextName = rawName;
        if (addPrefix) nextName = `${addPrefix}${nextName}`;
        if (addSuffix) nextName = `${nextName}${addSuffix}`;

        const clone = { ...item };
        if (targetShape === 'clash') {
            clone.name = nextName;
            if (dialerProxy && !clone['dialer-proxy'] && dialerProxy !== nextName) {
                clone['dialer-proxy'] = dialerProxy;
            }
        } else {
            clone.tag = nextName;
            if ('name' in clone) clone.name = nextName;
            if (dialerProxy && !clone.detour && !clone['dialer-proxy'] && dialerProxy !== nextName) {
                clone.detour = dialerProxy;
                clone['dialer-proxy'] = dialerProxy;
            }
        }
        out.push(clone);
    }
    return out;
}

/**
 * Parse a child `proxy-provider` payload strictly at `depth = 1` into builder-normalized
 * proxy objects (and optional `rawClashProxies`). Never recurses into nested URLs or providers.
 */
export async function parseProviderChildBuilderProxies(rawText, sourceUa, { includeRawProxies = false } = {}) {
    if (!rawText || typeof rawText !== 'string') {
        return { proxies: [], rawProxies: [] };
    }
    let content = rawText.trim();
    if (!content) return { proxies: [], rawProxies: [] };

    if (/^[A-Za-z0-9+/_=\s-]+$/.test(content) && !content.includes('://')) {
        const compact = content.replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/');
        if (compact.length >= 12 && compact.length % 4 !== 1) {
            try {
                const decoded = decodeBase64(compact + '='.repeat((4 - (compact.length % 4)) % 4));
                if (decoded && (decoded.includes('://') || decoded.includes('proxies:') || decoded.includes('payload:') || decoded.includes('server'))) {
                    content = decoded.trim();
                }
            } catch {
                // Keep original content
            }
        }
    }

    // Check Clash YAML `proxies:` or `payload:` (provider YAML format) or root YAML proxy array
    if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(content) && !content.startsWith('{')) {
        try {
            const sliced = sliceClashYamlSections(content, { proxiesOnly: true });
            const cleaned = stripNonStandardYamlCommentsFast(sliced);
            const yamlDoc = yaml.load(cleaned);
            const yamlList = Array.isArray(yamlDoc)
                ? yamlDoc
                : (yamlDoc && typeof yamlDoc === 'object'
                    ? (Array.isArray(yamlDoc.proxies) ? yamlDoc.proxies : (Array.isArray(yamlDoc.payload) ? yamlDoc.payload : null))
                    : null);
            if (Array.isArray(yamlList)) {
                const proxies = [];
                const rawProxies = [];
                for (const rawItem of yamlList) {
                    if (!rawItem || typeof rawItem !== 'object') continue;
                    const converted = convertYamlProxyToObject(rawItem);
                    if (converted) {
                        proxies.push(converted);
                        if (includeRawProxies) rawProxies.push(rawItem);
                    }
                }
                return { proxies, rawProxies };
            }
        } catch {
            // Fall through to general subscription parser / line parser
        }
    }

    const parsed = parseSubscriptionContent(content, { proxiesOnly: true, includeRawProxies });
    if (parsed && typeof parsed === 'object' && Array.isArray(parsed.proxies)) {
        return {
            proxies: parsed.proxies,
            rawProxies: Array.isArray(parsed.rawProxies) ? parsed.rawProxies : []
        };
    }

    const proxies = [];
    for (const seg of splitMixedInput(content)) {
        // Depth = 1 invariant: never follow remote URLs inside a child provider payload!
        if (seg.kind === 'remote') continue;
        const localRes = await parseLocalSegment(seg, sourceUa);
        if (Array.isArray(localRes.proxies) && localRes.proxies.length > 0) {
            proxies.push(...localRes.proxies);
        }
    }
    return { proxies, rawProxies: [] };
}

/**
 * Parse a Clash YAML string if it contains `proxy-providers`, slicing away massive `rules:` first.
 */
export function tryLoadClashYamlWithProviders(rawContent) {
    if (!rawContent || typeof rawContent !== 'string' || !rawContent.includes('proxy-providers')) {
        return null;
    }
    try {
        const sliced = sliceClashYamlSections(rawContent, { proxiesOnly: true, keepProxyProviders: true });
        const cleaned = stripNonStandardYamlCommentsFast(sliced);
        const doc = yaml.load(cleaned);
        if (doc && typeof doc === 'object' && !Array.isArray(doc)
            && doc['proxy-providers'] && typeof doc['proxy-providers'] === 'object') {
            return doc;
        }
    } catch {
        return null;
    }
    return null;
}

/**
 * Expand single-depth (`depth = 1`) nested `proxy-providers` from an upstream Clash YAML document
 * with strict public-HTTPS anti-SSRF validation and same-origin `@headers` credential isolation.
 */
export async function expandNestedClashProviders(yamlDoc, {
    parentUrl = '',
    userAgent = 'clash.meta',
    directives = null,
    allowCrossOrigin = false,
    includeRawProxies = false,
    maxProviders = MAX_NESTED_PROVIDERS_PER_SOURCE,
    maxNodes = 4000,
    customFetcher = null
} = {}) {
    const descriptors = extractOrderedNestedProviders(yamlDoc);
    if (descriptors.length === 0) {
        return {
            hasProviders: false,
            proxies: [],
            rawProxies: [],
            userinfos: [],
            expandedCount: 0,
            blockedCrossOriginCount: 0,
            unsafeUrlCount: 0,
            failedProviders: []
        };
    }

    const effectiveAllowCrossOrigin = Boolean(allowCrossOrigin || directives?.expandProviders === true);
    const parentCustomHeaders = (directives?.headers && typeof directives.headers === 'object')
        ? directives.headers
        : null;
    const redirectMode = directives?.redirect === 'follow' ? 'follow' : 'manual';

    const proxies = [];
    const rawProxies = [];
    const userinfos = [];
    let expandedCount = 0;
    let blockedCrossOriginCount = 0;
    let unsafeUrlCount = 0;
    const failedProviders = [];

    const inlineDescriptors = descriptors.filter(d => d.kind === 'inline');
    for (const desc of inlineDescriptors) {
        const converted = [];
        const rawList = [];
        for (const rawItem of desc.inlineList) {
            const conv = convertYamlProxyToObject(rawItem);
            if (conv) {
                converted.push(conv);
                if (includeRawProxies) rawList.push(rawItem);
            }
        }
        const overridden = applyClashProviderSpecOverrides(converted, desc.spec, { targetShape: 'builder' });
        proxies.push(...overridden);
        if (includeRawProxies) {
            rawProxies.push(...applyClashProviderSpecOverrides(rawList, desc.spec, { targetShape: 'clash' }));
        }
        expandedCount += 1;
    }

    const httpCandidates = [];
    for (const desc of descriptors) {
        if (desc.kind !== 'http') continue;
        if (!isPublicHttpsProviderUrl(desc.url)) {
            unsafeUrlCount += 1;
            continue;
        }
        const sameHost = Boolean(parentUrl && isSameOriginHostname(parentUrl, desc.url));
        if (!sameHost && !effectiveAllowCrossOrigin) {
            blockedCrossOriginCount += 1;
            continue;
        }
        httpCandidates.push({ ...desc, sameHost });
        if (httpCandidates.length >= maxProviders) break;
    }

    for (let start = 0; start < httpCandidates.length; start += 4) {
        const batch = httpCandidates.slice(start, start + 4);
        const batchResults = await Promise.all(batch.map(async (cand) => {
            const { providerUa, providerHeaders } = extractProviderHeaderUaAndCustom(cand.spec?.header);
            const effectiveUa = providerUa || userAgent || 'clash.meta';
            // Same-origin credential isolation: inherit parent @headers ONLY on exact hostname match!
            const mergedHeaders = cand.sameHost
                ? { ...(parentCustomHeaders || {}), ...providerHeaders }
                : { ...providerHeaders };
            const hasHeaders = Object.keys(mergedHeaders).length > 0;

            try {
                let text = '';
                let userinfo = '';
                if (typeof customFetcher === 'function') {
                    const res = await customFetcher(cand.url, {
                        userAgent: effectiveUa,
                        headers: hasHeaders ? mergedHeaders : null,
                        redirect: redirectMode,
                        sameHost: cand.sameHost
                    });
                    if (!res || !res.text) {
                        return { name: cand.name, ok: false, reason: '未返回内容' };
                    }
                    text = res.text;
                    userinfo = res.subscriptionUserinfo || '';
                } else {
                    const fetchOpts = {
                        returnError: true,
                        redirect: redirectMode,
                        ...(hasHeaders ? { headers: mergedHeaders } : {})
                    };
                    const fetched = await fetchSubscriptionWithFormat(cand.url, effectiveUa, fetchOpts);
                    if (!fetched || fetched.errorReason || !fetched.content) {
                        return { name: cand.name, ok: false, reason: fetched?.errorReason || '拉取失败' };
                    }
                    text = fetched.content;
                    userinfo = fetched.subscriptionUserinfo || '';
                }

                const parsedChild = await parseProviderChildBuilderProxies(text, effectiveUa, { includeRawProxies });
                const childProxies = applyClashProviderSpecOverrides(parsedChild.proxies, cand.spec, { targetShape: 'builder' });
                const childRaw = includeRawProxies
                    ? applyClashProviderSpecOverrides(parsedChild.rawProxies, cand.spec, { targetShape: 'clash' })
                    : [];
                return {
                    name: cand.name,
                    ok: true,
                    proxies: childProxies,
                    rawProxies: childRaw,
                    userinfo
                };
            } catch (err) {
                return {
                    name: cand.name,
                    ok: false,
                    reason: err?.message || '拉取失败'
                };
            }
        }));

        for (const res of batchResults) {
            if (!res.ok) {
                failedProviders.push({ name: res.name, reason: res.reason });
                continue;
            }
            expandedCount += 1;
            if (res.userinfo) userinfos.push(res.userinfo);
            proxies.push(...res.proxies);
            if (includeRawProxies && res.rawProxies.length > 0) {
                rawProxies.push(...res.rawProxies);
            }
        }
        if (proxies.length > maxNodes) {
            break;
        }
    }

    return {
        hasProviders: true,
        proxies,
        rawProxies,
        userinfos,
        expandedCount,
        blockedCrossOriginCount,
        unsafeUrlCount,
        failedProviders
    };
}
