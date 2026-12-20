import yaml from 'js-yaml';
import { ProxyParser } from '../parsers/ProxyParser.js';
import { sanitizeClashProxyBooleans } from '../parsers/convertYamlProxyToObject.js';
import { convertSurgeProxyToObject } from '../parsers/convertSurgeProxyToObject.js';
import { parseInlineProxyObject, splitMixedInput } from '../parsers/mixedInputParser.js';
import {
    parseSubscriptionContent,
    sliceClashYamlSections,
    stripNonStandardYamlCommentsFast
} from '../parsers/subscription/subscriptionContentParser.js';
import {
    expandNestedClashProviders
} from '../parsers/subscription/nestedProviderExpander.js';
import { decodeBase64, parseCountryFromNodeName } from '../utils.js';
import { stripCommentsPreservingLines } from '../utils/commentProcessor.js';
import {
    AUTO_RETRY_USER_AGENTS,
    DEFAULT_UPSTREAM_USER_AGENT,
    applyNodeNamingTransforms,
    applyPerSourceTransforms,
    extractSourceDirectivesByLine,
    resolveUpstreamUserAgent
} from '../parsers/sourceDirectives.js';
import { ClashConfigBuilder } from '../builders/ClashConfigBuilder.js';
import {
    buildProxyFingerprint,
    filterProxiesByOptions,
    isInfoHintNodeName,
    isValidProxyNode
} from '../builders/helpers/proxyHelpers.js';
import { InvalidConfigError, ServiceError } from '../services/errors.js';
import { aggregateSubscriptionUserinfos } from '../utils/subscriptionUserinfo.js';

const MAX_BYTES = 2 * 1024 * 1024;
const MAX_SOURCES = 24;
const MAX_NODES = 4000;
const BUILTIN = new Set(['DIRECT', 'REJECT', 'REJECT-DROP', 'PASS', 'GLOBAL']);
const PROXY_TYPES = new Set(['ss', 'ssr', 'vmess', 'vless', 'trojan', 'hysteria', 'hysteria2',
    'tuic', 'socks5', 'http', 'wireguard', 'snell', 'anytls', 'mieru', 'sudoku', 'masque', 'ssh']);
const converter = new ClashConfigBuilder('', [], [], {}, 'zh-CN');

export function validateReferences(config) {
    const entries = [...(config.proxies || []), ...(config['proxy-groups'] || [])];
    const byName = new Map();
    for (const entry of entries) {
        if (BUILTIN.has(entry.name) || byName.has(entry.name)) {
            throw new InvalidConfigError('配置存在保留名称或重名。');
        }
        byName.set(entry.name, entry);
    }
    const visiting = new Set();
    const visited = new Set();
    const visit = (name) => {
        if (BUILTIN.has(name) || visited.has(name)) return;
        if (!byName.has(name)) throw new InvalidConfigError('配置存在未定义的代理引用。');
        if (visiting.has(name)) throw new InvalidConfigError('配置存在代理链循环。');
        visiting.add(name);
        const entry = byName.get(name);
        for (const member of entry.proxies || []) visit(member);
        if (entry['dialer-proxy']) visit(entry['dialer-proxy']);
        visiting.delete(name);
        visited.add(name);
    };
    for (const name of byName.keys()) visit(name);
    for (const rule of config.rules || []) {
        const parts = rule.split(',').map(part => part.trim());
        if (parts[0] === 'RULE-SET' && !config['rule-providers']?.[parts[1]]) {
            throw new InvalidConfigError('配置存在未定义的规则集。');
        }
        visit(parts[0] === 'MATCH' ? parts[1] : parts[2]);
    }
}

function sourceUrl(value) {
    const url = new URL(value);
    // These are subscription fetches, not proxy node addresses. Never follow
    // provider-controlled URLs or forward administrator/browser credentials.
    if (url.protocol !== 'https:' || url.username || url.password
        || !url.hostname.includes('.') || /^[\d.]+$/.test(url.hostname)
        || url.hostname.includes(':')
        || /(^|\.)(localhost|local|internal|test|invalid)$/.test(url.hostname)) {
        throw new InvalidConfigError('订阅来源须使用公网 HTTPS 域名，不能使用本机地址或 URL 内嵌账号密码。');
    }
    return url;
}

const inlineSourceCache = new Map();
const INLINE_CACHE_TTL_MS = 45 * 1000;
const INLINE_CACHE_MAX = 16;

async function readSource(value, { userAgent = DEFAULT_UPSTREAM_USER_AGENT, directives = null, forceRefresh = false } = {}) {
    const initialUrl = sourceUrl(value);
    const rawUa = resolveUpstreamUserAgent({ sourceDirectives: directives, explicitUa: userAgent, fallbackUa: DEFAULT_UPSTREAM_USER_AGENT });
    const isAutoRetry = rawUa.toLowerCase() === 'auto-retry';
    const uaCandidates = isAutoRetry ? AUTO_RETRY_USER_AGENTS : [rawUa];
    const allowRedirectFollow = directives?.redirect === 'follow';
    const customHeaders = directives?.headers && typeof directives.headers === 'object' ? directives.headers : null;
    const hdrKey = customHeaders
        ? Object.entries(customHeaders).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `${k}:${v}`).join('\n')
        : '';
    const cacheKey = `${initialUrl.toString()}\0${rawUa}\0${allowRedirectFollow ? 'follow' : 'manual'}\0${hdrKey}`;

    const allowMockCache = Boolean(directives?.enableCacheInTest);
    const isMockFetch = Boolean(globalThis.fetch && (globalThis.fetch._isMockFunction || globalThis.fetch.mock));
    if (!forceRefresh && (allowMockCache || !isMockFetch)) {
        const hit = inlineSourceCache.get(cacheKey);
        if (hit && hit.fetchRef === globalThis.fetch && (Date.now() - hit.ts) <= INLINE_CACHE_TTL_MS) {
            return hit.value;
        }
    }

    let lastError = null;

    for (let attempt = 0; attempt < uaCandidates.length; attempt++) {
        const candidateUa = uaCandidates[attempt];
        let currentUrl = initialUrl;
        let response;
        try {
            for (let hop = 0; hop <= (allowRedirectFollow ? 3 : 0); hop++) {
                const reqHeaders = { ...(customHeaders || {}), 'User-Agent': candidateUa };
                // Workers rejects redirect: 'error' before sending a request. Manual
                // returns 3xx unchanged, so redirects are rejected by default or validated per hop.
                const request = new Request(currentUrl.toString(), {
                    headers: reqHeaders,
                    redirect: 'manual',
                    signal: AbortSignal.timeout(10000)
                });
                response = await fetch(request);
                if (allowRedirectFollow && response.status >= 300 && response.status < 400) {
                    const loc = response.headers?.get?.('location');
                    if (!loc || hop === 3) break;
                    currentUrl = sourceUrl(new URL(loc, currentUrl).toString());
                    continue;
                }
                break;
            }
        } catch (error) {
            if (error instanceof ServiceError) {
                throw error;
            }
            const timeout = ['AbortError', 'TimeoutError'].includes(error.name);
            throw new ServiceError(timeout ? '来源请求超时' : '来源连接失败', 502);
        }

        if (!response.ok) {
            const status = Number(response.status) || 0;
            if (status >= 300 && status < 400) {
                const rawLoc = response.headers?.get?.('location') || '';
                let safeRedirectUrl = '';
                let unsafeRedirect = false;
                if (rawLoc) {
                    try {
                        safeRedirectUrl = sourceUrl(new URL(rawLoc, currentUrl).toString()).toString();
                    } catch {
                        unsafeRedirect = true;
                    }
                }
                const redirectMsg = allowRedirectFollow
                    ? '来源 3xx 重定向跳转次数超过 3 次上限'
                    : (unsafeRedirect
                        ? '来源触发 3xx 重定向，但目标非安全公网 HTTPS 地址'
                        : '来源触发 3xx 重定向（未自动跟随跳转）');
                const redirectErr = new ServiceError(redirectMsg, 502);
                redirectErr.isRedirect3xx = true;
                redirectErr.statusCode = status;
                if (safeRedirectUrl) {
                    redirectErr.redirectUrl = safeRedirectUrl;
                }
                lastError = redirectErr;
                throw lastError;
            }
            lastError = new ServiceError(`来源返回 HTTP ${response.status}`, 502);
            if (isAutoRetry && [401, 403, 406].includes(status) && attempt + 1 < uaCandidates.length) {
                continue;
            }
            throw lastError;
        }

        const reader = response.body.getReader();
        const chunks = [];
        let size = 0;
        try {
            while (true) {
                const { done, value: chunk } = await reader.read();
                if (done) break;
                size += chunk.byteLength;
                if (size > MAX_BYTES) throw new Error('订阅响应过大');
                chunks.push(chunk);
            }
        } finally {
            await reader.cancel();
        }
        const buffer = new Uint8Array(size);
        let offset = 0;
        for (const chunk of chunks) { buffer.set(chunk, offset); offset += chunk.byteLength; }
        const decoded = new TextDecoder().decode(buffer);
        if (isAutoRetry && /^<!doctype\s+html|^<html[\s>]/i.test(decoded.trim()) && attempt + 1 < uaCandidates.length) {
            lastError = new ServiceError('上游返回 HTML 拦截页', 502);
            continue;
        }
        const subscriptionUserinfo = response.headers?.get?.('subscription-userinfo') || undefined;
        const okResult = { text: decoded, effectiveUa: candidateUa, subscriptionUserinfo };
        if ((allowMockCache || !isMockFetch) && decoded.length <= 1536 * 1024) {
            if (inlineSourceCache.size >= INLINE_CACHE_MAX) {
                const oldest = inlineSourceCache.keys().next().value;
                if (oldest !== undefined) inlineSourceCache.delete(oldest);
            }
            inlineSourceCache.set(cacheKey, { ts: Date.now(), fetchRef: globalThis.fetch, value: okResult });
        }
        return okResult;
    }

    throw lastError || new ServiceError('来源连接失败', 502);
}

function normalizeClashProxyCandidate(candidate) {
    if (!candidate || typeof candidate !== 'object' || !candidate.type) return null;
    const loweredType = String(candidate.type).toLowerCase();
    if (PROXY_TYPES.has(loweredType) && candidate.server && candidate.port !== undefined) {
        return { ...candidate, type: loweredType };
    }
    const parsed = parseInlineProxyObject(JSON.stringify(candidate));
    return parsed ? converter.convertProxy(parsed) : null;
}

async function parseNodes(text, context = {}) {
    const depth = Number(context?.depth) || 0;
    const slicedInitial = sliceClashYamlSections(text);
    let content = stripNonStandardYamlCommentsFast(slicedInitial).trim();
    // Decode the envelope, never percent-decode an entire URI (passwords may
    // intentionally contain encoded @, ?, or # characters).
    if (/^[A-Za-z0-9+/_=\s-]+$/.test(content) && !content.includes('://')) {
        const compact = content.replace(/\s/g, '').replace(/-/g, '+').replace(/_/g, '/');
        if (compact.length % 4 !== 1) {
            const decodedRaw = decodeBase64(compact + '='.repeat((4 - compact.length % 4) % 4));
            content = stripNonStandardYamlCommentsFast(sliceClashYamlSections(decodedRaw)).trim();
        }
    }
    let object;
    if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(content)) {
        try { object = yaml.load(content); } catch { /* URI lists are not YAML. */ }
    }
    if (object && typeof object === 'object' && !Array.isArray(object)) {
        const upstreamGroupNames = new Set(
            (Array.isArray(object['proxy-groups']) ? object['proxy-groups'] : [])
                .map(g => (g && typeof g.name === 'string' ? g.name.trim() : ''))
                .filter(Boolean)
        );
        if (object['proxy-providers'] && Object.keys(object['proxy-providers']).length) {
            if (depth > 0) {
                throw new InvalidConfigError('嵌套 Provider 超过单层展开上限（禁止多层递归）。');
            }
            const nestedRes = await expandNestedClashProviders(object, {
                parentUrl: context?.parentUrl || '',
                userAgent: context?.userAgent || DEFAULT_UPSTREAM_USER_AGENT,
                directives: context?.directives || null,
                allowCrossOrigin: Boolean(context?.directives?.expandProviders),
                maxNodes: MAX_NODES,
                customFetcher: async (childUrl, fetchMeta) => readSource(childUrl, {
                    userAgent: fetchMeta.userAgent,
                    directives: {
                        ...(fetchMeta.headers ? { headers: fetchMeta.headers } : {}),
                        ...(fetchMeta.redirect === 'follow' ? { redirect: 'follow' } : {})
                    }
                })
            });
            if (nestedRes.blockedCrossOriginCount > 0) {
                throw new InvalidConfigError('上游包含跨域名嵌套 Provider，默认已拦截；若确属可信源，请在该源添加 @expand-providers 指令。');
            }
            if (nestedRes.unsafeUrlCount > 0 && nestedRes.proxies.length === 0 && (!Array.isArray(object.proxies) || object.proxies.length === 0)) {
                throw new InvalidConfigError('上游嵌套 Provider 地址非安全公网 HTTPS 域名，已拒绝拉取。');
            }
            const directProxies = Array.isArray(object.proxies) ? object.proxies : [];
            const convertedNested = nestedRes.proxies.map(p => converter.convertProxy(p)).filter(Boolean);
            return {
                raw: [...directProxies, ...convertedNested],
                upstreamGroupNames,
                nestedUserinfos: nestedRes.userinfos || []
            };
        }
        if (Array.isArray(object.proxies)) {
            return { raw: object.proxies, upstreamGroupNames };
        }
        if (Array.isArray(object.payload)) {
            return { raw: object.payload, upstreamGroupNames };
        }
        const single = normalizeClashProxyCandidate(object);
        if (single) return { raw: [single], upstreamGroupNames: new Set() };
    }
    if (Array.isArray(object) && object.length > 0 && object.every(item => item && typeof item === 'object')) {
        const normalizedList = object.map(normalizeClashProxyCandidate).filter(Boolean);
        if (normalizedList.length === object.length) {
            return { raw: normalizedList, upstreamGroupNames: new Set() };
        }
    }

    const parsed = parseSubscriptionContent(content, { proxiesOnly: true });
    if (parsed?.proxies) {
        return {
            raw: parsed.proxies.map(proxy => converter.convertProxy(proxy)).filter(Boolean),
            upstreamGroupNames: new Set()
        };
    }
    const lines = Array.isArray(parsed) ? parsed : content.split(/\r?\n/);
    const nodes = [];
    for (const line of lines) {
        if (typeof line !== 'string') {
            if (line?.type) nodes.push(converter.convertProxy(line));
            continue;
        }
        const trimmedLine = line.trim();
        if (!trimmedLine || trimmedLine.startsWith('#') || trimmedLine.startsWith('//') || trimmedLine.startsWith(';')) continue;
        // A fetched subscription cannot turn this endpoint into a recursive fetcher.
        if (/^https?:\/\//i.test(trimmedLine)) throw new InvalidConfigError('来源返回嵌套订阅地址，需显式添加到输入源。');

        const proxy = await ProxyParser.parse(trimmedLine)
            || convertSurgeProxyToObject(trimmedLine)
            || parseInlineProxyObject(trimmedLine);
        if (!proxy) throw new InvalidConfigError('来源含不支持的节点格式。');
        nodes.push(converter.convertProxy(proxy));
    }
    return { raw: nodes.filter(Boolean), upstreamGroupNames: new Set() };
}

async function normalizeSource(text, context = {}) {
    const { raw, upstreamGroupNames, nestedUserinfos = [] } = await parseNodes(text, context);
    if (!raw.length) {
        throw new InvalidConfigError('来源未返回任何节点（响应为空或订阅已失效）。');
    }
    if (raw.length > MAX_NODES) {
        throw new InvalidConfigError(`来源单源节点数量超限（共 ${raw.length} 个，上限 ${MAX_NODES} 个）。`);
    }
    let materialized;
    if (typeof text === 'string' && text.includes('&') && text.includes('*')) {
        let fields = 0;
        materialized = JSON.parse(JSON.stringify(raw, (_key, value) => {
            // Bound alias expansion in untrusted YAML before materializing a copy.
            if (++fields > 200000) throw new InvalidConfigError('来源配置过于复杂。');
            return value;
        }));
    } else {
        materialized = JSON.parse(JSON.stringify(raw));
    }
    const names = new Map();
    const proxies = [];
    for (let i = 0; i < materialized.length; i++) {
        const rawItem = materialized[i];
        if (!rawItem || typeof rawItem !== 'object') continue;
        const proxy = sanitizeClashProxyBooleans({ ...rawItem, type: String(rawItem.type || '').trim().toLowerCase() });
        if (!PROXY_TYPES.has(proxy.type) || !isValidProxyNode(proxy)) {
            continue;
        }
        const original = String(proxy.name || `${proxy.type}-${i + 1}`).trim();
        if (/[\r\n,]/.test(original)) {
            continue;
        }
        if (names.has(original)) {
            let suffix = 2;
            let candidateName = `${original} ${suffix}`;
            while (names.has(candidateName)) {
                suffix++;
                candidateName = `${original} ${suffix}`;
            }
            names.set(candidateName, candidateName);
            proxy.name = candidateName;
        } else {
            names.set(original, original);
            proxy.name = original;
        }
        proxy.port = Number(proxy.port);
        proxies.push(proxy);
    }
    if (!proxies.length) throw new InvalidConfigError('来源无有效代理节点。');
    let strippedGroupDialers = 0;
    for (const proxy of proxies) {
        const dp = proxy['dialer-proxy'];
        if (!dp) continue;
        const target = names.get(dp);
        if (target) {
            proxy['dialer-proxy'] = target;
        } else if (upstreamGroupNames.has(dp)) {
            delete proxy['dialer-proxy'];
            strippedGroupDialers++;
        } else {
            throw new InvalidConfigError('节点依赖未展开的前置组或不存在的节点，不能安全转换为纯节点配置。');
        }
    }
    return { proxies, strippedGroupDialers, nestedUserinfos };
}

function filterBatchPreservingDialerTargets(batch, filterOptions) {
    const { proxies: filtered, filteredInfoCount, excludedCount } = filterProxiesByOptions(batch, filterOptions);
    if (filtered.length === batch.length) {
        return { proxies: batch, filteredInfoCount: 0, excludedCount: 0 };
    }
    const neededDialers = new Set(filtered.map(p => p?.['dialer-proxy']).filter(Boolean));
    if (neededDialers.size === 0) {
        return { proxies: filtered, filteredInfoCount, excludedCount };
    }
    const survivedSet = new Set(filtered);
    const rescued = batch.filter(p => survivedSet.has(p) || neededDialers.has(p.name));
    return { proxies: rescued, filteredInfoCount, excludedCount };
}

function deduplicateInlineBatches(sourceBatches, { enabled = true } = {}) {
    if (!enabled) {
        return {
            batches: sourceBatches.filter(b => Array.isArray(b) && b.length > 0),
            dedupedCount: 0
        };
    }

    const seenByFp = new Map();
    let dedupedCount = 0;
    const batches = [];

    for (let bIdx = 0; bIdx < sourceBatches.length; bIdx++) {
        const batch = sourceBatches[bIdx];
        const referencedInBatch = new Set(
            batch.map(p => p?.['dialer-proxy']).filter(Boolean)
        );
        const kept = [];
        for (const proxy of batch) {
            const fp = buildProxyFingerprint(proxy);
            if (!fp || referencedInBatch.has(proxy.name)) {
                kept.push(proxy);
                continue;
            }
            const isInfo = isInfoHintNodeName(proxy.name);
            const regionCode = isInfo ? '' : (parseCountryFromNodeName(proxy.name)?.code || '');
            const bucket = seenByFp.get(fp);

            if (!bucket) {
                const slot = { batchRef: kept, idx: kept.length, isInfo, regionCode };
                kept.push(proxy);
                seenByFp.set(fp, [slot]);
                continue;
            }

            const infoSlot = !isInfo ? bucket.find(entry => entry.isInfo) : null;
            if (infoSlot) {
                infoSlot.batchRef[infoSlot.idx] = proxy;
                infoSlot.isInfo = false;
                infoSlot.regionCode = regionCode;
                dedupedCount++;
                continue;
            }

            if (isInfo) {
                dedupedCount++;
                continue;
            }

            const sameOrUnlabeledRegion = bucket.some(entry =>
                !entry.isInfo && (!entry.regionCode || !regionCode || entry.regionCode === regionCode)
            );
            if (sameOrUnlabeledRegion) {
                dedupedCount++;
                continue;
            }

            const slot = { batchRef: kept, idx: kept.length, isInfo: false, regionCode };
            kept.push(proxy);
            bucket.push(slot);
        }
        if (kept.length > 0) {
            batches.push(kept);
        }
    }

    return { batches, dedupedCount };
}

function disambiguateCrossSourceNames(sourceBatches) {
    const usedNames = new Set();
    const merged = [];

    for (const batch of sourceBatches) {
        const renamedInBatch = new Map();
        for (const proxy of batch) {
            const baseName = proxy.name;
            let finalName = baseName;
            let suffix = 2;
            while (usedNames.has(finalName)) {
                finalName = `${baseName} ${suffix}`;
                suffix += 1;
            }
            usedNames.add(finalName);
            if (finalName !== baseName) {
                renamedInBatch.set(baseName, finalName);
                proxy.name = finalName;
            }
        }
        if (renamedInBatch.size > 0) {
            for (const proxy of batch) {
                if (proxy['dialer-proxy'] && renamedInBatch.has(proxy['dialer-proxy'])) {
                    proxy['dialer-proxy'] = renamedInBatch.get(proxy['dialer-proxy']);
                }
            }
        }
        merged.push(...batch);
    }

    return merged;
}

function resolveInlineSourceSegments(rawInput) {
    const directiveIndex = extractSourceDirectivesByLine(rawInput || '');
    const attach = (seg) => {
        const directives = seg.directives || directiveIndex.getForRange(seg.startLine, seg.endLine);
        if (directives) seg.directives = directives;
        return seg;
    };
    const cleanedInput = stripCommentsPreservingLines(rawInput || '');
    const trimmed = cleanedInput.trim();
    if (!trimmed) return [];
    const rawLines = cleanedInput.split(/\r?\n/);
    let firstLine = 1;
    let lastLine = rawLines.length;
    while (firstLine <= lastLine && !rawLines[firstLine - 1].trim()) firstLine++;
    while (lastLine >= firstLine && !rawLines[lastLine - 1].trim()) lastLine--;

    if (/^[A-Za-z0-9+/_=\s-]+$/.test(trimmed) && !trimmed.includes('://')) {
        const lines = trimmed.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
        if (lines.length <= 1) {
            return [attach({ raw: trimmed, kind: 'raw', startLine: firstLine, endLine: lastLine })];
        }
        const compact = lines.join('').replace(/-/g, '+').replace(/_/g, '/');
        try {
            const decoded = decodeBase64(compact + '='.repeat((4 - compact.length % 4) % 4));
            if (decoded.includes('://') || decoded.includes('proxies:')) {
                return [attach({ raw: trimmed, kind: 'raw', startLine: firstLine, endLine: lastLine })];
            }
        } catch {
            // Treat multi-line separate Base64 entries individually below.
        }
    }

    try {
        const yamlObj = yaml.load(trimmed);
        if (yamlObj && typeof yamlObj === 'object' && !Array.isArray(yamlObj)
            && (Array.isArray(yamlObj.proxies) || yamlObj['proxy-providers'])) {
            return [attach({ raw: trimmed, kind: 'configDoc', startLine: firstLine, endLine: lastLine })];
        }
    } catch {
        // Mixed multi-source input is not a single YAML document.
    }

    const segments = splitMixedInput(rawInput || '');
    if (segments.length === 1 && segments[0].kind === 'configDoc') {
        return [attach({ raw: trimmed, kind: 'configDoc', startLine: segments[0].startLine, endLine: segments[0].endLine, directives: segments[0].directives })];
    }

    const deduplicated = [];
    const seen = new Set();
    for (const seg of segments) {
        if (!seen.has(seg.raw)) {
            seen.add(seg.raw);
            deduplicated.push(attach({
                raw: seg.raw,
                kind: seg.kind,
                startLine: seg.startLine,
                endLine: seg.endLine,
                directives: seg.directives
            }));
        }
    }
    return deduplicated;
}

async function runInlineCollection(input, {
    allowEmpty = false,
    dedupe = true,
    filterInfoNodes = false,
    exclude = '',
    replace = '',
    rename = '',
    userAgent = DEFAULT_UPSTREAM_USER_AGENT
} = {}) {
    if (typeof input !== 'string') {
        throw new InvalidConfigError('输入内容为空。');
    }
    if (new TextEncoder().encode(input).byteLength > MAX_BYTES) {
        throw new InvalidConfigError('输入内容体积超限（超过 2 MiB 上限）。');
    }
    const rawTrimmed = input.trim();
    const activeTrimmed = stripCommentsPreservingLines(input).trim();
    if (rawTrimmed && !activeTrimmed) {
        if (allowEmpty) {
            return {
                proxies: [],
                warnings: ['当前输入仅包含注释内容，尚未启用有效订阅或节点。'],
                dedupedCount: 0,
                filteredInfoCount: 0,
                excludedCount: 0,
                results: [],
                originMap: new WeakMap()
            };
        }
        throw new InvalidConfigError('输入内容仅包含注释，请至少保留一条有效订阅或节点。');
    }
    const sourceSegments = resolveInlineSourceSegments(input);
    if (!activeTrimmed || !sourceSegments.length) {
        throw new InvalidConfigError('输入内容未包含任何有效订阅或节点。');
    }
    const remoteSourceCount = sourceSegments.filter(seg => /^https?:\/\//i.test(seg.raw)).length;
    if (remoteSourceCount > MAX_SOURCES) {
        throw new InvalidConfigError(`远程订阅源数量超限（当前 ${remoteSourceCount} 个，上限 ${MAX_SOURCES} 个）。`);
    }
    if (sourceSegments.length > MAX_NODES) {
        throw new InvalidConfigError(`输入条目数量超限（当前 ${sourceSegments.length} 条，上限 ${MAX_NODES} 条）。`);
    }
    const results = [];
    const originMap = new WeakMap();
    for (let start = 0; start < sourceSegments.length; start += 4) {
        results.push(...await Promise.all(sourceSegments.slice(start, start + 4).map(async (seg, offset) => {
            const index = start + offset + 1;
            const remote = /^https?:\/\//i.test(seg.raw);
            const directives = seg.directives || null;
            const configuredUa = remote ? resolveUpstreamUserAgent({ sourceDirectives: directives, explicitUa: userAgent, fallbackUa: DEFAULT_UPSTREAM_USER_AGENT }) : undefined;
            try {
                let text = seg.raw;
                let effectiveUa = configuredUa;
                let subscriptionUserinfo;
                if (remote) {
                    const fetched = await readSource(seg.raw, { userAgent, directives });
                    text = fetched.text;
                    effectiveUa = fetched.effectiveUa;
                    subscriptionUserinfo = fetched.subscriptionUserinfo;
                }
                const { proxies: normalizedProxies, strippedGroupDialers, nestedUserinfos } = await normalizeSource(text, {
                    parentUrl: remote ? seg.raw : '',
                    userAgent: effectiveUa || userAgent,
                    directives,
                    depth: 0
                });
                if (!subscriptionUserinfo && Array.isArray(nestedUserinfos) && nestedUserinfos.length > 0) {
                    subscriptionUserinfo = aggregateSubscriptionUserinfos(nestedUserinfos)?.header || nestedUserinfos[0];
                }
                const { proxies } = applyPerSourceTransforms(normalizedProxies, directives, {
                    sourceName: directives?.name || `#${index}`,
                    getName: (p) => p?.name,
                    setName: (p, next) => { if (p) p.name = next; },
                    getDialer: (p) => p?.['dialer-proxy'],
                    setDialer: (p, next) => { if (p && p['dialer-proxy'] !== undefined) p['dialer-proxy'] = next; }
                });
                if (!proxies.length) {
                    throw new ServiceError('单源过滤后无剩余节点', 422);
                }
                const attachedCrossDialer = typeof directives?.dialer === 'string' ? directives.dialer.trim() : '';
                for (const p of proxies) {
                    originMap.set(p, {
                        sourceIndex: index,
                        sourceKind: remote ? 'remote' : seg.kind,
                        startLine: seg.startLine,
                        endLine: seg.endLine,
                        singleNode: !remote && proxies.length === 1,
                        crossDialer: attachedCrossDialer && p['dialer-proxy'] === attachedCrossDialer ? attachedCrossDialer : ''
                    });
                }
                const warning = strippedGroupDialers > 0
                    ? `来源 ${index}：已剥离 ${strippedGroupDialers} 个节点对上游策略组的 dialer-proxy 引用`
                    : undefined;
                return {
                    index,
                    kind: remote ? 'remote' : seg.kind,
                    startLine: seg.startLine,
                    endLine: seg.endLine,
                    status: 'ok',
                    proxies,
                    directives,
                    effectiveUa,
                    subscriptionUserinfo,
                    warning
                };
            } catch (error) {
                let reason = error instanceof ServiceError ? error.message : '拉取或解析失败';
                if (remote && directives?.passthrough === 'provider') {
                    reason = `${reason}（纯净节点池需服务端展开节点，若被 CF 拦截请切至「自定义」模式交由本机 Clash 直连）`;
                }
                return {
                    index,
                    kind: remote ? 'remote' : seg.kind,
                    startLine: seg.startLine,
                    endLine: seg.endLine,
                    status: 'failed',
                    reason,
                    directives,
                    effectiveUa: configuredUa,
                    ...(error?.isRedirect3xx ? { isRedirect3xx: true } : {}),
                    ...(typeof error?.redirectUrl === 'string' && error.redirectUrl ? { redirectUrl: error.redirectUrl } : {}),
                    warning: `来源 ${index}：${reason}`
                };
            }
        })));
        if (results.reduce((count, result) => count + (result.proxies?.length || 0), 0) > MAX_NODES) {
            throw new InvalidConfigError('合并后的节点数量超过 4000。');
        }
    }

    let filteredInfoCount = 0;
    let excludedCount = 0;
    const filteredBatches = [];
    for (const result of results) {
        if (!Array.isArray(result.proxies)) continue;
        const { proxies: keptInBatch, filteredInfoCount: fi, excludedCount: ex } =
            filterBatchPreservingDialerTargets(result.proxies, { filterInfoNodes, exclude });
        filteredInfoCount += fi;
        excludedCount += ex;
        if (keptInBatch.length > 0) {
            filteredBatches.push(keptInBatch);
        }
    }

    const { batches, dedupedCount } = deduplicateInlineBatches(filteredBatches, { enabled: dedupe !== false });
    let proxies = disambiguateCrossSourceNames(batches);
    const warnings = results.flatMap(result => result.warning ? [result.warning] : []);

    // Guard cross-source `@dialer=...` nodes: if the upstream front relay source went offline or was
    // filtered out, skip affected `@dialer`-chained nodes rather than leaking direct traffic or crashing.
    const mergedNameSet = new Set(proxies.map(p => p.name));
    let skippedMissingCrossRelay = 0;
    proxies = proxies.filter((p) => {
        const meta = originMap.get(p);
        if (meta?.crossDialer && p['dialer-proxy'] === meta.crossDialer && !mergedNameSet.has(meta.crossDialer)) {
            skippedMissingCrossRelay += 1;
            return false;
        }
        return true;
    });
    if (skippedMissingCrossRelay > 0) {
        warnings.push(`已跳过 ${skippedMissingCrossRelay} 个前置中转节点未就绪的跨源链式节点（防止直连泄露）。`);
    }

    if (replace || rename) {
        proxies = applyNodeNamingTransforms(proxies, {
            replace,
            rename,
            getName: (p) => p?.name,
            setName: (p, next) => { if (p) p.name = next; },
            getDialer: (p) => p?.['dialer-proxy'],
            setDialer: (p, next) => { if (p && p['dialer-proxy'] !== undefined) p['dialer-proxy'] = next; }
        }).proxies;
    }

    if (filteredInfoCount > 0) {
        warnings.push(`已动态过滤 ${filteredInfoCount} 个套餐到期/流量提示占位节点。`);
    }
    if (excludedCount > 0) {
        warnings.push(`已按排除规则屏蔽 ${excludedCount} 个指定节点。`);
    }
    if (dedupedCount > 0) {
        warnings.push(`已自动合并去重 ${dedupedCount} 个连接参数完全相同的重复节点。`);
    }
    if (!allowEmpty && !proxies.length) {
        throw new ServiceError('没有可用节点，未生成替代配置。请检查订阅或节点来源。', 422);
    }
    if (proxies.length > MAX_NODES) throw new InvalidConfigError('合并后的节点数量超过 4000。');
    const aggregatedUserinfo = aggregateSubscriptionUserinfos(
        results.map(r => r.subscriptionUserinfo).filter(Boolean)
    )?.header;
    return { proxies, warnings, dedupedCount, filteredInfoCount, excludedCount, subscriptionUserinfo: aggregatedUserinfo, results, originMap };
}

export async function collectInlineProxies(input, options = {}) {
    const { proxies, warnings, dedupedCount, filteredInfoCount, excludedCount, subscriptionUserinfo } =
        await runInlineCollection(input, { allowEmpty: false, ...options });
    return { proxies, warnings, dedupedCount, filteredInfoCount, excludedCount, subscriptionUserinfo };
}

export async function inspectInlineSources(input, options = {}) {
    return runInlineCollection(input, { allowEmpty: true, ...options });
}

export async function buildClashProfile(input, mode = 'inline', options = {}) {
    if (!['inline', 'smart'].includes(mode)) {
        throw new InvalidConfigError('未知的 Clash 生成模式。');
    }
    const { proxies, warnings, dedupedCount, filteredInfoCount, excludedCount, subscriptionUserinfo } =
        await collectInlineProxies(input, options);
    const proxyNames = proxies.map(p => p.name);
    const config = {
        mode: 'rule',
        proxies,
        'proxy-groups': [
            {
                name: '🚀 全部节点',
                type: 'select',
                proxies: [...proxyNames, 'DIRECT']
            }
        ],
        rules: ['MATCH,🚀 全部节点']
    };
    validateReferences(config);
    const comment = '# 纯净内联节点池；DNS / TUN / 端口 / 分流规则均交由客户端本地覆写脚本接管。\n';
    const notices = warnings.map(warning => `# 来源提示：${warning}\n`).join('');
    return {
        config,
        warnings,
        dedupedCount,
        filteredInfoCount,
        excludedCount,
        yaml: comment + notices + yaml.dump(config, { noRefs: true, lineWidth: -1 }),
        ...(subscriptionUserinfo ? { subscriptionUserinfo } : {}),
        mode: 'inline',
        nodeCount: proxies.length
    };
}
