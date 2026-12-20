import { decodeBase64 } from '../../utils.js';
import { parseSubscriptionContent } from './subscriptionContentParser.js';

const MAX_SUBSCRIPTION_CHARS = 4 * 1024 * 1024;
const FETCH_TIMEOUT_MS = 10000;
const SUBSCRIPTION_URI_PATTERN = /^(ss|ssr|vmess|vless|hysteria|hysteria2|hy2|trojan|tuic|anytls|socks|socks5|socks5h|http-proxy|https-proxy|http\+tls|wireguard|wg|http|https):\/\//i;

function isPrivateOrReservedHost(hostname) {
    const host = String(hostname || '').trim().toLowerCase().replace(/^\[|\]$/g, '');
    if (!host) return true;
    if (host === 'localhost' || /(^|\.)(localhost|local|internal|invalid)$/.test(host)) {
        return true;
    }
    // IPv6 loopback, unspecified, link-local (fe80::/10), unique-local (fc00::/7), IPv4-mapped
    if (host.includes(':')) {
        if (host === '::1' || host === '::' || /^fe[89ab][0-9a-f]:/.test(host) || /^f[cd][0-9a-f]{2}:/.test(host)) {
            return true;
        }
        const v4Mapped = host.match(/::ffff:(\d+\.\d+\.\d+\.\d+)$/);
        if (v4Mapped) return isPrivateOrReservedHost(v4Mapped[1]);
        return false;
    }
    const ipv4 = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
    if (ipv4) {
        const [a, b] = [Number(ipv4[1]), Number(ipv4[2])];
        if (a === 0 || a === 10 || a === 127) return true;
        if (a === 169 && b === 254) return true;
        if (a === 172 && b >= 16 && b <= 31) return true;
        if (a === 192 && b === 168) return true;
        if (a === 100 && b >= 64 && b <= 127) return true;
        if (a >= 224) return true;
    }
    return false;
}

export function isSafeRemoteSubscriptionUrl(rawUrl) {
    try {
        const parsed = new URL(rawUrl);
        if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
        if (parsed.username || parsed.password) return false;
        if (isPrivateOrReservedHost(parsed.hostname)) return false;
        return true;
    } catch {
        return false;
    }
}

const MULTILINE_SUBSCRIPTION_URI_RE = /^[ \t]*(?:ss|ssr|vmess|vless|hysteria|hysteria2|hy2|trojan|tuic|anytls|socks|socks5|socks5h|http-proxy|https-proxy|http\+tls|wireguard|wg|http|https):\/\//im;

function hasSubscriptionUriLine(content) {
    return MULTILINE_SUBSCRIPTION_URI_RE.test(content);
}

function isLikelyTomlConfig(content) {
    return /^\s*\[[^\]]+\]\s*$/m.test(content) && /^\s*[A-Za-z0-9_.-]+\s*=/.test(content);
}

function isPlainSubscriptionContent(content) {
    if (!content || typeof content !== 'string') {
        return false;
    }
    return detectFormat(content) !== 'unknown' ||
        hasSubscriptionUriLine(content) ||
        isLikelyTomlConfig(content);
}

function decodeUriComponentIfNeeded(text) {
    const trimmed = text.trim();
    if (!trimmed.includes('%')) {
        return trimmed;
    }

    try {
        return decodeURIComponent(trimmed).trim();
    } catch {
        return trimmed;
    }
}

function normalizeBase64Candidate(text) {
    const compact = text.replace(/\s+/g, '');
    if (!compact || !/^[A-Za-z0-9+/_-]*={0,2}$/.test(compact)) {
        return null;
    }
    if (/=/.test(compact.replace(/={0,2}$/, ''))) {
        return null;
    }

    const withoutPadding = compact.replace(/=+$/, '');
    if (withoutPadding.length % 4 === 1) {
        return null;
    }

    const normalized = withoutPadding.replace(/-/g, '+').replace(/_/g, '/');
    return normalized + '='.repeat((4 - normalized.length % 4) % 4);
}

/**
 * Decode content only when the payload proves it is an encoded subscription.
 * @param {string} text - Raw text content
 * @returns {string} - Decoded content
 */
function decodeContent(text) {
    const urlDecodedText = decodeUriComponentIfNeeded(text);
    if (isPlainSubscriptionContent(urlDecodedText)) {
        return urlDecodedText;
    }

    const base64Candidate = normalizeBase64Candidate(urlDecodedText);
    if (!base64Candidate) {
        return urlDecodedText;
    }

    try {
        const decodedText = decodeUriComponentIfNeeded(decodeBase64(base64Candidate));
        if (isPlainSubscriptionContent(decodedText)) {
            return decodedText;
        }
    } catch {
        return urlDecodedText;
    }

    return urlDecodedText;
}

/**
 * Detect the format of subscription content
 * @param {string} content - Decoded subscription content
 * @returns {'clash'|'singbox'|'surge'|'unknown'} - Detected format
 */
function detectFormat(content) {
    const trimmed = content.trim();

    if (trimmed.startsWith('{')) {
        try {
            const parsed = JSON.parse(trimmed);
            if (parsed.outbounds || parsed.inbounds || parsed.route) {
                return 'singbox';
            }
        } catch {
            // Not valid JSON
        }
    }

    if (trimmed.includes('proxies:') || /(?:^|\n)proxy-providers[ \t]*:/m.test(trimmed)) {
        return 'clash';
    }

    if (/\[(General|Proxy|Rule|Proxy Group)\]/i.test(trimmed)) {
        return 'surge';
    }

    return 'unknown';
}

/**
 * Fetch subscription content and detect its format without parsing.
 * Enforces SSRF host guard, request timeout, payload size cap, per-source custom headers,
 * optional multi-client UA fallback (`auto-retry`), and credential-safe logging.
 * @param {string} url - The subscription URL to fetch
 * @param {string} userAgent - Optional User-Agent header (defaults to clash.meta; supports 'auto-retry')
 * @param {object} [fetchOptions] - Optional per-source fetch directives ({ headers, redirect, returnError })
 * @returns {Promise<{content: string, format: 'clash'|'singbox'|'surge'|'unknown', url: string, subscriptionUserinfo?: string, effectiveUa?: string, errorReason?: string, statusCode?: number}|null>}
 */
const ISOLATE_FETCH_CACHE_MAX = 16;
const ISOLATE_FETCH_CACHE_TTL_MS = 45 * 1000;
const ISOLATE_FETCH_CACHE_MAX_CHARS = 1536 * 1024;
const isolateFetchCache = new Map();
const isolateInFlight = new Map();

function buildFetchCacheKey(url, rawUa, redirectMode, customHeaders) {
    const hdrPart = customHeaders
        ? Object.entries(customHeaders).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `${k}:${v}`).join('\n')
        : '';
    return `${url}\0${rawUa || 'clash.meta'}\0${redirectMode}\0${hdrPart}`;
}

function isMockedFetchFn(fn) {
    return Boolean(fn && (fn._isMockFunction || fn.mock));
}

function getCachedFetchResult(cacheKey, allowMockCache = false) {
    if (!allowMockCache && isMockedFetchFn(globalThis.fetch)) return null;
    const entry = isolateFetchCache.get(cacheKey);
    if (!entry) return null;
    if (entry.fetchRef !== globalThis.fetch || (Date.now() - entry.ts) > ISOLATE_FETCH_CACHE_TTL_MS) {
        isolateFetchCache.delete(cacheKey);
        return null;
    }
    return entry.value;
}

function setCachedFetchResult(cacheKey, value, allowMockCache = false) {
    if (!allowMockCache && isMockedFetchFn(globalThis.fetch)) return;
    if (!value || value.errorReason || !value.content || value.content.length > ISOLATE_FETCH_CACHE_MAX_CHARS) {
        return;
    }
    if (isolateFetchCache.size >= ISOLATE_FETCH_CACHE_MAX) {
        const oldestKey = isolateFetchCache.keys().next().value;
        if (oldestKey !== undefined) isolateFetchCache.delete(oldestKey);
    }
    isolateFetchCache.set(cacheKey, {
        ts: Date.now(),
        fetchRef: globalThis.fetch,
        value
    });
}

export async function fetchSubscriptionWithFormat(url, userAgent, fetchOptions = {}) {
    if (!isSafeRemoteSubscriptionUrl(url)) {
        console.warn('Blocked unsafe remote subscription URL target');
        return fetchOptions?.returnError
            ? { errorReason: '订阅地址不合法或被安全策略拦截', statusCode: 0 }
            : null;
    }

    const rawUa = typeof userAgent === 'string' ? userAgent.trim() : '';
    const isAutoRetry = rawUa.toLowerCase() === 'auto-retry';
    const uaCandidates = isAutoRetry
        ? ['clash.meta', 'mihomo/1.19.3', 'clash-verge/v2.2.3', 'ClashParty/1.7.0', 'v2rayNG/1.9.16']
        : [rawUa || 'clash.meta'];

    const redirectMode = fetchOptions?.redirect === 'manual' ? 'manual' : 'follow';
    const customHeaders = fetchOptions?.headers && typeof fetchOptions.headers === 'object'
        ? fetchOptions.headers
        : null;

    const forceRefresh = Boolean(fetchOptions?.forceRefresh);
    const allowMockCache = Boolean(fetchOptions?.enableCacheInTest);
    const cacheKey = buildFetchCacheKey(url, rawUa, redirectMode, customHeaders);
    const canUseIsolateCache = !forceRefresh && (allowMockCache || !isMockedFetchFn(globalThis.fetch));
    if (canUseIsolateCache) {
        const cached = getCachedFetchResult(cacheKey, allowMockCache);
        if (cached) return cached;
        const pending = isolateInFlight.get(cacheKey);
        if (pending && pending.fetchRef === globalThis.fetch) {
            return pending.promise;
        }
    }

    const runFetch = async () => {
        let lastStatus = 0;
        let lastReason = '拉取失败或响应超时';
        let lastIsRedirect3xx = false;
        let lastRedirectUrl = '';
        const httpsPrefix = 'https:' + '//';

        for (let attempt = 0; attempt < uaCandidates.length; attempt++) {
        const candidateUa = uaCandidates[attempt];
        try {
            const headers = new Headers();
            if (customHeaders) {
                for (const [hk, hv] of Object.entries(customHeaders)) {
                    if (hk && hv) headers.set(hk, String(hv));
                }
            }
            if (candidateUa) {
                headers.set('User-Agent', candidateUa);
            }

            let currentUrl = url;
            let response;
            if (redirectMode === 'follow') {
                // Follow up to 3 hops manually when possible or verify final response.url for SSRF safety
                response = await fetch(currentUrl, {
                    method: 'GET',
                    headers,
                    redirect: 'follow',
                    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS)
                });
                if (response?.url && response.url !== currentUrl && !isSafeRemoteSubscriptionUrl(response.url)) {
                    throw new Error('Blocked unsafe redirect target');
                }
            } else {
                response = await fetch(currentUrl, {
                    method: 'GET',
                    headers,
                    redirect: 'manual',
                    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS)
                });
            }

            if (!response.ok) {
                lastStatus = Number(response.status) || 0;
                if (lastStatus >= 300 && lastStatus < 400) {
                    lastIsRedirect3xx = true;
                    const rawLoc = response.headers?.get?.('location') || '';
                    if (rawLoc) {
                        try {
                            const resolved = new URL(rawLoc, currentUrl).toString();
                            if (resolved.toLowerCase().startsWith(httpsPrefix) && isSafeRemoteSubscriptionUrl(resolved)) {
                                lastRedirectUrl = resolved;
                                lastReason = '来源触发 3xx 重定向（未自动跟随跳转）';
                            } else {
                                lastReason = '来源触发 3xx 重定向，但目标非安全公网 HTTPS 地址';
                            }
                        } catch {
                            lastReason = '来源触发 3xx 重定向，但跳转地址格式无效';
                        }
                    } else {
                        lastReason = '来源触发 3xx 重定向（未自动跟随跳转）';
                    }
                    throw new Error(lastReason);
                }
                lastReason = `来源返回 HTTP ${response.status}`;
                if (isAutoRetry && [401, 403, 406].includes(lastStatus) && attempt + 1 < uaCandidates.length) {
                    continue;
                }
                throw new Error(lastReason);
            }

            const text = await response.text();
            if (text.length > MAX_SUBSCRIPTION_CHARS) {
                lastReason = '订阅响应超过大小限制';
                throw new Error('Subscription payload exceeds size limit');
            }

            const trimmedRaw = text.trim();
            const looksLikeHtmlBlock = /^<!doctype\s+html|^<html[\s>]/i.test(trimmedRaw);
            if (isAutoRetry && (!trimmedRaw || looksLikeHtmlBlock) && attempt + 1 < uaCandidates.length) {
                lastReason = looksLikeHtmlBlock ? '上游返回 HTML 拦截页而非订阅内容' : '上游返回空内容';
                continue;
            }

            const content = decodeContent(text);
            const format = detectFormat(content);
            const subscriptionUserinfo = response.headers?.get?.('subscription-userinfo') || undefined;
            const okValue = { content, format, url, subscriptionUserinfo, effectiveUa: candidateUa };
            setCachedFetchResult(cacheKey, okValue, allowMockCache);
            return okValue;
        } catch (error) {
            const isTimeout = error?.name === 'TimeoutError' || error?.name === 'AbortError';
            if (isTimeout) {
                lastReason = '来源请求超时';
            } else if (!lastStatus && !lastReason) {
                lastReason = '拉取失败或连接异常';
            }
            if (!isAutoRetry || isTimeout || attempt + 1 >= uaCandidates.length) {
                console.warn(`Remote subscription fetch failed (${error?.name || 'Error'})`);
                return fetchOptions?.returnError
                    ? {
                        errorReason: lastReason,
                        statusCode: lastStatus,
                        ...(lastIsRedirect3xx ? { isRedirect3xx: true } : {}),
                        ...(lastRedirectUrl ? { redirectUrl: lastRedirectUrl } : {})
                    }
                    : null;
            }
        }
    }

    return fetchOptions?.returnError
        ? {
            errorReason: lastReason,
            statusCode: lastStatus,
            ...(lastIsRedirect3xx ? { isRedirect3xx: true } : {}),
            ...(lastRedirectUrl ? { redirectUrl: lastRedirectUrl } : {})
        }
        : null;
    };

    if (!canUseIsolateCache) {
        return runFetch();
    }
    const promise = runFetch().finally(() => {
        const cur = isolateInFlight.get(cacheKey);
        if (cur && cur.promise === promise) {
            isolateInFlight.delete(cacheKey);
        }
    });
    isolateInFlight.set(cacheKey, { fetchRef: globalThis.fetch, promise });
    return promise;
}

/**
 * Fetch subscription content from a URL and parse it
 * @param {string} url - The subscription URL to fetch
 * @param {string} userAgent - Optional User-Agent header
 * @param {object} [fetchOptions] - Optional per-source fetch directives
 * @returns {Promise<object|string[]|null>} - Parsed subscription content
 */
export async function fetchSubscription(url, userAgent, fetchOptions) {
    const fetched = await fetchSubscriptionWithFormat(url, userAgent, fetchOptions);
    if (!fetched || fetched.errorReason) return null;
    try {
        return parseSubscriptionContent(fetched.content);
    } catch {
        return null;
    }
}
