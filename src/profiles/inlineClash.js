import yaml from 'js-yaml';
import { ProxyParser } from '../parsers/ProxyParser.js';
import { parseSubscriptionContent } from '../parsers/subscription/subscriptionContentParser.js';
import { decodeBase64 } from '../utils.js';
import { ClashConfigBuilder } from '../builders/ClashConfigBuilder.js';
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

async function parseNodes(text) {
    let content = text.trim();
    // Decode the envelope, never percent-decode an entire URI (passwords may
    // intentionally contain encoded @, ?, or # characters).
    if (/^[A-Za-z0-9+/_=\s-]+$/.test(content)) {
        const compact = content.replace(/\s/g, '').replace(/-/g, '+').replace(/_/g, '/');
        content = decodeBase64(compact + '='.repeat((4 - compact.length % 4) % 4));
    }
    let object;
    try { object = yaml.load(content); } catch { /* URI lists are not YAML. */ }
    if (object && typeof object === 'object' && !Array.isArray(object)) {
        if (object['proxy-providers'] && Object.keys(object['proxy-providers']).length) {
            throw new InvalidConfigError('不自动递归拉取嵌套 Provider；请改用直接包含节点的订阅。');
        }
        if (Array.isArray(object.proxies)) return object.proxies;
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
        if (!line.trim() || line.trim().startsWith('#')) continue;
        // A fetched subscription cannot turn this endpoint into a recursive fetcher.
        if (/^https?:\/\//i.test(line.trim())) throw new InvalidConfigError('来源返回嵌套订阅地址，需显式添加到输入源。');
        const proxy = await ProxyParser.parse(line);
        if (!proxy) throw new InvalidConfigError('来源含不支持的节点格式。');
        nodes.push(converter.convertProxy(proxy));
    }
    return nodes.filter(Boolean);
}

async function sourceId(source) {
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(source)));
    // Numeric suffixes cannot accidentally match country patterns such as DE/CA.
    return [...digest.slice(0, 6)].reduce((value, byte) => value * 256n + BigInt(byte), 0n).toString();
}

async function normalizeSource(text, id) {
    const raw = await parseNodes(text);
    if (!raw.length || raw.length > MAX_NODES) throw new InvalidConfigError('来源无节点或节点数量超限。');
    let fields = 0;
    const proxies = JSON.parse(JSON.stringify(raw, (_key, value) => {
        // Bound alias expansion in untrusted YAML before materializing a copy.
        if (++fields > 200000) throw new InvalidConfigError('来源配置过于复杂。');
        return value;
    }));
    const names = new Map();
    for (let i = 0; i < proxies.length; i++) {
        const proxy = proxies[i];
        if (!proxy || typeof proxy !== 'object' || !PROXY_TYPES.has(proxy.type) || !proxy.server
            || !Number.isInteger(Number(proxy.port)) || Number(proxy.port) < 1 || Number(proxy.port) > 65535) {
            throw new InvalidConfigError('来源含无效代理节点。');
        }
        const original = String(proxy.name || `${proxy.type}-${i + 1}`).trim();
        if (names.has(original)) throw new InvalidConfigError('同一来源存在重名节点，请先在来源中消除歧义。');
        if (/[\r\n,]/.test(original)) throw new InvalidConfigError('节点名称不能包含换行或逗号。');
        const name = `[源${id}] ${original}`;
        names.set(original, name);
        proxy.name = name;
        proxy.port = Number(proxy.port);
    }
    for (const proxy of proxies) {
        if (proxy['dialer-proxy']) {
            const target = names.get(proxy['dialer-proxy']);
            if (!target) throw new InvalidConfigError('节点依赖未展开的前置组，不能安全转换为纯节点配置。');
            proxy['dialer-proxy'] = target;
        }
    }
    return proxies;
}

export async function collectInlineProxies(input) {
    if (typeof input !== 'string' || new TextEncoder().encode(input).byteLength > MAX_BYTES) {
        throw new InvalidConfigError('输入为空或超过 2 MiB。');
    }
    const trimmed = input.trim();
    // Whole YAML/JSON/Base64 is one source; URI and subscription lists are per-line.
    const lines = trimmed.split(/\r?\n/).map(line => line.trim()).filter(line => line && !line.startsWith('#'));
    const sources = lines.every(line => /^[a-z][\w+.-]*:\/\//i.test(line)) ? [...new Set(lines)] : [trimmed];
    if (!trimmed || sources.length > MAX_NODES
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
                return { proxies: await normalizeSource(text, await sourceId(source)) };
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
    const proxies = results.flatMap(result => result.proxies || []);
    const warnings = results.flatMap(result => result.warning ? [result.warning] : []);
    if (!proxies.length) throw new ServiceError('没有可用节点，未生成替代配置。请检查订阅或节点来源。', 422);
    if (proxies.length > MAX_NODES) throw new InvalidConfigError('合并后的节点数量超过 4000。');
    return { proxies, warnings };
}
