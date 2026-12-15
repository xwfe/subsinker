import yaml from 'js-yaml';
import { ProxyParser } from '../parsers/ProxyParser.js';
import { convertSurgeProxyToObject } from '../parsers/convertSurgeProxyToObject.js';
import { parseInlineProxyObject, splitMixedInput } from '../parsers/mixedInputParser.js';
import { parseSubscriptionContent } from '../parsers/subscription/subscriptionContentParser.js';
import { decodeBase64 } from '../utils.js';
import { ClashConfigBuilder } from '../builders/ClashConfigBuilder.js';
import { isValidProxyNode } from '../builders/helpers/proxyHelpers.js';
import { InvalidConfigError, ServiceError } from '../services/errors.js';

const MAX_BYTES = 2 * 1024 * 1024;
const MAX_SOURCES = 24;
const MAX_NODES = 4000;
const PROXY_TYPES = new Set(['ss', 'ssr', 'vmess', 'vless', 'trojan', 'hysteria', 'hysteria2',
    'tuic', 'socks5', 'http', 'wireguard', 'snell', 'anytls', 'mieru', 'ssh']);
const converter = new ClashConfigBuilder('', [], [], {}, 'zh-CN');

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

async function readSource(value) {
    const url = sourceUrl(value);
    let response;
    try {
        // Workers rejects redirect: 'error' before sending a request. Manual
        // returns 3xx unchanged, which the status check below rejects.
        const request = new Request(url.toString(), {
            headers: { 'User-Agent': 'clash.meta' }, redirect: 'manual',
            signal: AbortSignal.timeout(10000)
        });
        response = await fetch(request);
    } catch (error) {
        const timeout = ['AbortError', 'TimeoutError'].includes(error.name);
        throw new ServiceError(timeout ? '来源请求超时' : '来源连接失败', 502);
    }
    if (!response.ok) throw new ServiceError(`来源返回 HTTP ${response.status}`, 502);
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
    return new TextDecoder().decode(buffer);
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

async function parseNodes(text) {
    let content = text.trim();
    // Decode the envelope, never percent-decode an entire URI (passwords may
    // intentionally contain encoded @, ?, or # characters).
    if (/^[A-Za-z0-9+/_=\s-]+$/.test(content) && !content.includes('://')) {
        const compact = content.replace(/\s/g, '').replace(/-/g, '+').replace(/_/g, '/');
        if (compact.length % 4 !== 1) {
            content = decodeBase64(compact + '='.repeat((4 - compact.length % 4) % 4));
        }
    }
    let object;
    try { object = yaml.load(content); } catch { /* URI lists are not YAML. */ }
    if (object && typeof object === 'object' && !Array.isArray(object)) {
        if (object['proxy-providers'] && Object.keys(object['proxy-providers']).length) {
            throw new InvalidConfigError('不自动递归拉取嵌套 Provider；请改用直接包含节点的订阅。');
        }
        if (Array.isArray(object.proxies)) return object.proxies;
        const single = normalizeClashProxyCandidate(object);
        if (single) return [single];
    }
    if (Array.isArray(object) && object.length > 0 && object.every(item => item && typeof item === 'object')) {
        const normalizedList = object.map(normalizeClashProxyCandidate).filter(Boolean);
        if (normalizedList.length === object.length) return normalizedList;
    }

    const parsed = parseSubscriptionContent(content);
    if (parsed?.proxies) return parsed.proxies.map(proxy => converter.convertProxy(proxy)).filter(Boolean);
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
    return nodes.filter(Boolean);
}

async function normalizeSource(text) {
    const raw = await parseNodes(text);
    if (!raw.length || raw.length > MAX_NODES) throw new InvalidConfigError('来源无节点或节点数量超限。');
    let fields = 0;
    const materialized = JSON.parse(JSON.stringify(raw, (_key, value) => {
        // Bound alias expansion in untrusted YAML before materializing a copy.
        if (++fields > 200000) throw new InvalidConfigError('来源配置过于复杂。');
        return value;
    }));
    const names = new Map();
    const proxies = [];
    for (let i = 0; i < materialized.length; i++) {
        const proxy = materialized[i];
        if (!proxy || typeof proxy !== 'object' || !PROXY_TYPES.has(proxy.type) || !isValidProxyNode(proxy)) {
            continue;
        }
        const original = String(proxy.name || `${proxy.type}-${i + 1}`).trim();
        if (/[\r\n,]/.test(original)) {
            continue;
        }
        if (names.has(original)) throw new InvalidConfigError('同一来源存在重名节点，请先在来源中消除歧义。');
        // Keep original node names intact so users can trace nodes directly back to their origin.
        names.set(original, original);
        proxy.name = original;
        proxy.port = Number(proxy.port);
        proxies.push(proxy);
    }
    if (!proxies.length) throw new InvalidConfigError('来源无有效代理节点。');
    for (const proxy of proxies) {
        if (proxy['dialer-proxy']) {
            const target = names.get(proxy['dialer-proxy']);
            if (!target) throw new InvalidConfigError('节点依赖未展开的前置组，不能安全转换为纯节点配置。');
            proxy['dialer-proxy'] = target;
        }
    }
    return proxies;
}

/**
 * Preserve every node's original name by default; only append a numeric suffix
 * when two separate sources define colliding node names, updating intra-source
 * dialer-proxy references in lockstep.
 */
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

function resolveInlineSources(trimmed) {
    if (!trimmed) return [];

    if (/^[A-Za-z0-9+/_=\s-]+$/.test(trimmed) && !trimmed.includes('://')) {
        const lines = trimmed.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
        if (lines.length <= 1) return [trimmed];
        const compact = lines.join('').replace(/-/g, '+').replace(/_/g, '/');
        try {
            const decoded = decodeBase64(compact + '='.repeat((4 - compact.length % 4) % 4));
            if (decoded.includes('://') || decoded.includes('proxies:')) return [trimmed];
        } catch {
            // Treat multi-line separate Base64 entries individually below.
        }
    }

    try {
        const yamlObj = yaml.load(trimmed);
        if (yamlObj && typeof yamlObj === 'object' && !Array.isArray(yamlObj)
            && (Array.isArray(yamlObj.proxies) || yamlObj['proxy-providers'])) {
            return [trimmed];
        }
    } catch {
        // Mixed multi-source input is not a single YAML document.
    }

    const segments = splitMixedInput(trimmed);
    if (segments.length === 1 && segments[0].kind === 'configDoc') {
        return [trimmed];
    }

    const deduplicated = [];
    const seen = new Set();
    for (const seg of segments) {
        if (!seen.has(seg.raw)) {
            seen.add(seg.raw);
            deduplicated.push(seg.raw);
        }
    }
    return deduplicated;
}

export async function collectInlineProxies(input) {
    if (typeof input !== 'string' || new TextEncoder().encode(input).byteLength > MAX_BYTES) {
        throw new InvalidConfigError('输入为空或超过 2 MiB。');
    }
    const trimmed = input.trim();
    const sources = resolveInlineSources(trimmed);
    if (!trimmed || !sources.length || sources.length > MAX_NODES
        || sources.filter(source => /^https?:\/\//i.test(source)).length > MAX_SOURCES) {
        throw new InvalidConfigError('最多支持 24 个远程订阅、4000 个节点。');
    }
    const results = [];
    // Bound network fan-out and preserve source ordering for reproducible output.
    for (let start = 0; start < sources.length; start += 4) {
        results.push(...await Promise.all(sources.slice(start, start + 4).map(async (source, offset) => {
            const index = start + offset + 1;
            try {
                const remote = /^https?:\/\//i.test(source);
                const text = remote ? await readSource(source) : source;
                return { proxies: await normalizeSource(text) };
            } catch (error) {
                // Do not expose fetch errors: they may include a full credential URL.
                const reason = error instanceof ServiceError ? error.message : '拉取或解析失败';
                return { warning: `来源 ${index}：${reason}` };
            }
        })));
        if (results.reduce((count, result) => count + (result.proxies?.length || 0), 0) > MAX_NODES) {
            throw new InvalidConfigError('合并后的节点数量超过 4000。');
        }
    }
    const batches = results.filter(result => Array.isArray(result.proxies)).map(result => result.proxies);
    const proxies = disambiguateCrossSourceNames(batches);
    const warnings = results.flatMap(result => result.warning ? [result.warning] : []);
    if (!proxies.length) throw new ServiceError('没有可用节点，未生成替代配置。请检查订阅或节点来源。', 422);
    if (proxies.length > MAX_NODES) throw new InvalidConfigError('合并后的节点数量超过 4000。');
    return { proxies, warnings };
}
