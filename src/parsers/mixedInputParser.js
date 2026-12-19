import yaml from 'js-yaml';
import { ProxyParser } from './ProxyParser.js';
import { convertYamlProxyToObject } from './convertYamlProxyToObject.js';
import { convertSurgeProxyToObject } from './convertSurgeProxyToObject.js';
import { parseSubscriptionContent } from './subscription/subscriptionContentParser.js';
import { decodeBase64, tryDecodeSubscriptionLines } from '../utils.js';
import { stripCommentsPreservingLines } from '../utils/commentProcessor.js';
import { extractSourceDirectivesByLine } from './sourceDirectives.js';

const URI_LINE_RE = /^[a-z][a-z0-9+.-]*:\/\//i;
const REMOTE_URL_RE = /^https?:\/\//i;
const SURGE_PROXY_LINE_RE = /^(?:[^=;{\[\r\n]+=\s*(?:ss|shadowsocks|ssr|shadowsocksr|vmess|trojan|tuic|hysteria2|hy2|socks5|socks5-tls|http|https|snell)\s*,|(?:shadowsocks|vmess|trojan|http|socks5)\s*=\s*[^,\s]+:\d+\s*,)/i;
const YAML_BLOCK_START_RE = /^(proxies\s*:|-\s+(name|type|server|tag)\s*:)/i;
const SINGBOX_OUTBOUND_TYPES = new Set([
    'shadowsocks', 'vmess', 'vless', 'trojan', 'hysteria', 'hysteria2',
    'tuic', 'anytls', 'socks', 'http', 'wireguard', 'ssr', 'snell'
]);

/**
 * Split heterogeneous user input into discrete source segments while keeping
 * whole-document configs intact when no extra lines are mixed in.
 * Preserves 1-based raw editor line numbers across single-line and multi-line comments,
 * and attaches any per-source `@key=value` directives scoped to each segment.
 */
export function splitMixedInput(input) {
    if (!input || typeof input !== 'string') return [];
    const directiveIndex = extractSourceDirectivesByLine(input);
    const cleanedInput = stripCommentsPreservingLines(input);
    const trimmed = cleanedInput.trim();
    if (!trimmed) return [];

    const rawLines = cleanedInput.split(/\r?\n/);

    // Fast path: the entire active input is already a valid single config document.
    // Skip expensive whole-doc parsing when input clearly begins with a URI/URL scheme.
    const direct = URI_LINE_RE.test(trimmed)
        ? null
        : parseSubscriptionContent(cleanedInput, { alreadyCleaned: true });
    if (direct && typeof direct === 'object' && direct.type) {
        let firstLine = 1;
        let lastLine = rawLines.length;
        while (firstLine <= lastLine && !rawLines[firstLine - 1].trim()) firstLine++;
        while (lastLine >= firstLine && !rawLines[lastLine - 1].trim()) lastLine--;
        const directives = directiveIndex.getForRange(firstLine, lastLine);
        return [{
            kind: 'configDoc',
            raw: trimmed,
            parsed: direct,
            startLine: firstLine,
            endLine: lastLine,
            ...(directives ? { directives } : {})
        }];
    }

    const segments = [];
    let yamlBuffer = [];
    let yamlStartLine = 0;
    let yamlEndLine = 0;

    const attachDirectives = (seg) => {
        const directives = directiveIndex.getForRange(seg.startLine, seg.endLine);
        if (directives) seg.directives = directives;
        return seg;
    };

    const flushYamlBuffer = () => {
        if (yamlBuffer.length === 0) return;
        const rawBlock = yamlBuffer.join('\n');
        const startLine = yamlStartLine;
        const endLine = yamlEndLine;
        yamlBuffer = [];
        yamlStartLine = 0;
        yamlEndLine = 0;
        const normalizedYaml = /^\s*proxies\s*:/i.test(rawBlock)
            ? rawBlock
            : `proxies:\n${rawBlock.split('\n').map(line => `  ${line}`).join('\n')}`;
        segments.push(attachDirectives({ kind: 'yamlBlock', raw: normalizedYaml, startLine, endLine }));
    };

    for (let idx = 0; idx < rawLines.length; idx++) {
        const rawLine = rawLines[idx];
        const lineNo = idx + 1;
        const line = rawLine.trim();
        if (!line) {
            if (directiveIndex.byLine.has(lineNo)) {
                flushYamlBuffer();
            }
            continue;
        }

        if (URI_LINE_RE.test(line)) {
            flushYamlBuffer();
            segments.push(attachDirectives({
                kind: REMOTE_URL_RE.test(line) ? 'remote' : 'uri',
                raw: line,
                startLine: lineNo,
                endLine: lineNo
            }));
            continue;
        }

        if (SURGE_PROXY_LINE_RE.test(line)) {
            flushYamlBuffer();
            segments.push(attachDirectives({ kind: 'surgeLine', raw: line, startLine: lineNo, endLine: lineNo }));
            continue;
        }

        if (/^(-\s*)?\{.*\}\s*,?\s*$/.test(line)) {
            flushYamlBuffer();
            segments.push(attachDirectives({
                kind: 'inlineObject',
                raw: line.replace(/,\s*$/, ''),
                startLine: lineNo,
                endLine: lineNo
            }));
            continue;
        }

        if (YAML_BLOCK_START_RE.test(line)) {
            if (yamlBuffer.length === 0) yamlStartLine = lineNo;
            yamlEndLine = lineNo;
            yamlBuffer.push(rawLine);
            continue;
        }

        if (yamlBuffer.length > 0 && (/^\s+\S/.test(rawLine) || /^-\s+/.test(line))) {
            yamlEndLine = lineNo;
            yamlBuffer.push(rawLine);
            continue;
        }

        flushYamlBuffer();
        segments.push(attachDirectives({ kind: 'raw', raw: line, startLine: lineNo, endLine: lineNo }));
    }

    flushYamlBuffer();
    return segments;
}

/**
 * Parse an inline JSON outbound or YAML flow proxy object into internal proxy representation.
 */
export function parseInlineProxyObject(raw) {
    const cleaned = stripCommentsPreservingLines(raw).trim().replace(/^-\s*/, '');
    try {
        const jsonObj = JSON.parse(cleaned);
        if (jsonObj && typeof jsonObj === 'object') {
            if (jsonObj.server && jsonObj.server_port && SINGBOX_OUTBOUND_TYPES.has(jsonObj.type)) {
                return { ...jsonObj, tag: jsonObj.tag || jsonObj.name || `${jsonObj.type}-${jsonObj.server}:${jsonObj.server_port}` };
            }
            const fromYamlShape = convertYamlProxyToObject(jsonObj);
            if (fromYamlShape) return fromYamlShape;
        }
    } catch {
        // Fall through to YAML flow parsing.
    }

    try {
        const loaded = yaml.load(cleaned);
        const candidate = Array.isArray(loaded) ? loaded[0] : loaded;
        if (candidate && typeof candidate === 'object') {
            if (candidate.server && candidate.server_port && SINGBOX_OUTBOUND_TYPES.has(candidate.type)) {
                return { ...candidate, tag: candidate.tag || candidate.name || `${candidate.type}-${candidate.server}:${candidate.server_port}` };
            }
            return convertYamlProxyToObject(candidate);
        }
    } catch {
        return null;
    }
    return null;
}

/**
 * Parse any non-remote local segment into internal proxy objects (and optional config overrides).
 */
export async function parseLocalSegment(segment, userAgent) {
    if (!segment) return { proxies: [], config: null };

    if (segment.kind === 'configDoc' && segment.parsed) {
        return {
            proxies: Array.isArray(segment.parsed.proxies) ? segment.parsed.proxies.filter(p => p?.tag) : [],
            config: segment.parsed.config || null
        };
    }

    if (segment.kind === 'uri') {
        const parsed = await ProxyParser.parse(segment.raw, userAgent);
        if (!parsed) return { proxies: [], config: null };
        if (Array.isArray(parsed)) {
            return { proxies: parsed.filter(p => p?.tag), config: null };
        }
        return { proxies: parsed.tag ? [parsed] : [], config: null };
    }

    if (segment.kind === 'surgeLine') {
        const proxy = convertSurgeProxyToObject(segment.raw);
        return { proxies: proxy ? [proxy] : [], config: null };
    }

    if (segment.kind === 'inlineObject') {
        const proxy = parseInlineProxyObject(segment.raw);
        return { proxies: proxy ? [proxy] : [], config: null };
    }

    if (segment.kind === 'yamlBlock') {
        const parsed = parseSubscriptionContent(segment.raw);
        if (parsed && typeof parsed === 'object' && Array.isArray(parsed.proxies)) {
            return {
                proxies: parsed.proxies.filter(p => p?.tag),
                config: parsed.config || null
            };
        }
        return { proxies: [], config: null };
    }

    // Raw line: may be Base64-encoded full config or Base64-encoded URI list.
    const raw = segment.raw.trim();
    const compact = raw.replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/');
    if (/^[A-Za-z0-9+/=]+$/.test(compact) && compact.length >= 16 && compact.length % 4 !== 1) {
        try {
            const padded = compact + '='.repeat((4 - (compact.length % 4)) % 4);
            const decoded = decodeBase64(padded);
            const asDoc = parseSubscriptionContent(decoded);
            if (asDoc && typeof asDoc === 'object' && asDoc.type) {
                return {
                    proxies: Array.isArray(asDoc.proxies) ? asDoc.proxies.filter(p => p?.tag) : [],
                    config: asDoc.config || null
                };
            }
        } catch {
            // Fall through to line-by-line decoding.
        }
    }

    let decodedLines = tryDecodeSubscriptionLines(raw, { decodeUriComponent: true });
    if (!Array.isArray(decodedLines)) {
        decodedLines = [decodedLines];
    }
    const strippedDecoded = stripCommentsPreservingLines(
        decodedLines.filter(l => typeof l === 'string').join('\n')
    ).split(/\r?\n/);

    const proxies = [];
    const nestedRemoteUrls = [];
    for (const line of strippedDecoded) {
        const trimmedLine = line.trim();
        if (!trimmedLine) continue;
        if (REMOTE_URL_RE.test(trimmedLine)) {
            nestedRemoteUrls.push(trimmedLine);
            continue;
        }
        if (URI_LINE_RE.test(trimmedLine)) {
            const p = await ProxyParser.parse(trimmedLine, userAgent);
            if (p?.tag) proxies.push(p);
        } else if (SURGE_PROXY_LINE_RE.test(trimmedLine)) {
            const p = convertSurgeProxyToObject(trimmedLine);
            if (p?.tag) proxies.push(p);
        } else if (/^(-\s*)?\{.*\}\s*$/.test(trimmedLine)) {
            const p = parseInlineProxyObject(trimmedLine);
            if (p?.tag) proxies.push(p);
        }
    }

    return { proxies, config: null, nestedRemoteUrls };
}
