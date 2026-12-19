import { scanLinesWithComments } from '../utils/commentProcessor.js';

export const DEFAULT_UPSTREAM_USER_AGENT = 'clash.meta';

export const AUTO_RETRY_USER_AGENTS = [
    'clash.meta',
    'mihomo/1.19.3',
    'clash-verge/v2.2.3',
    'ClashParty/1.7.0',
    'v2rayNG/1.9.16'
];

const RECOGNIZED_DIRECTIVE_KEYS = new Set([
    'ua',
    'user-agent',
    'name',
    'alias',
    'prefix',
    'suffix',
    'include',
    'filter',
    'exclude',
    'redirect',
    'passthrough',
    'provider',
    'headers',
    'header',
    'dialer',
    'dialer-proxy',
    'dialer_proxy',
    'relay',
    'detour',
    'dialer-copy',
    'dialer_copy',
    'relay-copy',
    'relay_copy'
]);

const FORBIDDEN_HEADER_NAMES = new Set([
    'host',
    'cookie',
    'set-cookie',
    'connection',
    'keep-alive',
    'proxy-authenticate',
    'proxy-authorization',
    'te',
    'trailer',
    'transfer-encoding',
    'upgrade',
    'content-length',
    'origin',
    'referer'
]);

function normalizeDirectiveKey(rawKey) {
    const k = String(rawKey || '').trim().toLowerCase();
    if (k === 'user-agent') return 'ua';
    if (k === 'alias') return 'name';
    if (k === 'filter') return 'include';
    if (k === 'provider') return 'passthrough';
    if (k === 'header') return 'headers';
    if (k === 'dialer-proxy' || k === 'dialer_proxy' || k === 'relay' || k === 'detour') return 'dialer';
    if (k === 'dialer-copy' || k === 'dialer_copy' || k === 'relay-copy' || k === 'relay_copy') return 'dialerCopy';
    return k;
}

export function sanitizeCustomFetchHeaders(rawHeaders) {
    if (!rawHeaders) return {};
    const out = {};
    const entries = typeof rawHeaders === 'string'
        ? rawHeaders.split(/[;\r\n]+/)
        : Object.entries(rawHeaders).map(([k, v]) => `${k}: ${v}`);

    for (const item of entries) {
        const idx = String(item).indexOf(':');
        if (idx <= 0) continue;
        const rawName = String(item).slice(0, idx).trim();
        const rawVal = String(item).slice(idx + 1).trim();
        if (!rawName || !rawVal) continue;
        if (!/^[A-Za-z0-9-]+$/.test(rawName)) continue;
        const lower = rawName.toLowerCase();
        if (FORBIDDEN_HEADER_NAMES.has(lower)) continue;
        if (lower.startsWith('cf-') || lower.startsWith('x-forwarded-') || lower === 'x-real-ip' || lower.startsWith('sec-')) {
            continue;
        }
        if (/[\r\n\0]/.test(rawVal)) continue;
        out[rawName] = rawVal;
    }
    return out;
}

/**
 * Parse `@key=value` (supports `"quoted value"`, `'quoted value'`, or unquoted token)
 * and boolean flags (`@passthrough`, `@redirect`) from a comment fragment.
 */
export function parseDirectivesFromCommentText(commentText) {
    if (!commentText || typeof commentText !== 'string' || !commentText.includes('@')) {
        return null;
    }
    // Strip comment delimiters at start/end
    const body = commentText
        .replace(/^\s*(?:\/\*+|\/\/+|#+|;+)\s*/, '')
        .replace(/\s*\*+\/\s*$/, '');

    const pattern = /(?:^|[\s,;])@([A-Za-z][A-Za-z0-9_-]*)(?:=(?:"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)'|([^\s,;]+)))?/g;
    let found = null;
    let match;

    while ((match = pattern.exec(body)) !== null) {
        const rawKey = match[1];
        if (!RECOGNIZED_DIRECTIVE_KEYS.has(rawKey.toLowerCase())) {
            continue;
        }
        const key = normalizeDirectiveKey(rawKey);
        const hasExplicitVal = match[2] !== undefined || match[3] !== undefined || match[4] !== undefined;
        let val = '';
        if (match[2] !== undefined) {
            val = match[2].replace(/\\(["\\])/g, '$1');
        } else if (match[3] !== undefined) {
            val = match[3].replace(/\\(['\\])/g, '$1');
        } else if (match[4] !== undefined) {
            val = match[4];
        }

        if (!found) found = {};

        if (key === 'redirect') {
            const norm = hasExplicitVal ? val.trim().toLowerCase() : 'follow';
            if (norm === 'follow' || norm === 'true' || norm === '1' || norm === 'yes') {
                found.redirect = 'follow';
            } else if (norm === 'manual' || norm === 'false' || norm === '0' || norm === 'no') {
                found.redirect = 'manual';
            }
        } else if (key === 'passthrough') {
            const norm = hasExplicitVal ? val.trim().toLowerCase() : 'provider';
            if (norm === 'provider' || norm === 'clash-provider' || norm === 'true' || norm === '1' || norm === 'yes') {
                found.passthrough = 'provider';
            } else if (norm === 'false' || norm === '0' || norm === 'off' || norm === 'none') {
                found.passthrough = '';
            }
        } else if (key === 'dialerCopy') {
            const norm = hasExplicitVal ? val.trim().toLowerCase() : 'true';
            if (norm === 'true' || norm === '1' || norm === 'yes' || norm === 'copy') {
                found.dialerCopy = true;
            } else if (norm === 'false' || norm === '0' || norm === 'no' || norm === 'off') {
                found.dialerCopy = false;
            }
        } else if (key === 'headers') {
            const parsedHeaders = sanitizeCustomFetchHeaders(val);
            if (Object.keys(parsedHeaders).length > 0) {
                found.headers = { ...(found.headers || {}), ...parsedHeaders };
            }
        } else if (key === 'prefix' || key === 'suffix') {
            // Preserve intentional leading/trailing spaces inside quoted prefix/suffix
            if (val.length > 0 && !/[\r\n]/.test(val)) {
                found[key] = val;
            }
        } else {
            const trimmedVal = val.trim();
            if (trimmedVal && !/[\r\n]/.test(trimmedVal)) {
                found[key] = trimmedVal;
            }
        }
    }

    return found;
}

export function mergeDirectives(base, override) {
    if (!base && !override) return null;
    const merged = { ...(base || {}) };
    if (override) {
        for (const [k, v] of Object.entries(override)) {
            if (v === undefined || v === null || v === '') {
                delete merged[k];
            } else if (k === 'headers' && typeof v === 'object') {
                merged.headers = { ...(merged.headers || {}), ...v };
            } else {
                merged[k] = v;
            }
        }
    }
    return Object.keys(merged).length > 0 ? merged : null;
}

/**
 * Scan raw multi-line input and index per-line comment directives so every parsed
 * segment `[startLine, endLine]` can look up its own isolated source policy.
 */
export function extractSourceDirectivesByLine(rawInput) {
    const empty = {
        byLine: new Map(),
        getForRange: () => null
    };
    if (!rawInput || typeof rawInput !== 'string' || !rawInput.includes('@')) {
        return empty;
    }

    const { lines } = scanLinesWithComments(rawInput, { mode: 'mixed' });
    const lineMeta = lines.map(({ tokens }) => {
        let hasCode = false;
        let directives = null;
        for (const tok of tokens) {
            if (tok.type === 'code' && tok.text.trim().length > 0) {
                hasCode = true;
            } else if (tok.type === 'comment' && tok.kind !== 'block') {
                const parsed = parseDirectivesFromCommentText(tok.text);
                if (parsed) {
                    directives = mergeDirectives(directives, parsed);
                }
            }
        }
        const isBlank = tokens.length === 0 || tokens.every(t => !t.text.trim());
        return { hasCode, isBlank, directives };
    });

    const byLine = new Map();
    lineMeta.forEach((meta, idx) => {
        if (meta.directives) {
            byLine.set(idx + 1, meta.directives);
        }
    });

    const getForRange = (startLine, endLine = startLine) => {
        const s = Math.max(1, Number(startLine) || 1);
        const e = Math.min(lineMeta.length, Math.max(s, Number(endLine) || s));
        if (lineMeta.length === 0 || s > lineMeta.length) return null;

        // 1. Collect contiguous comment-only directive lines immediately above `startLine`
        const precedingChain = [];
        for (let ln = s - 1; ln >= 1; ln--) {
            const meta = lineMeta[ln - 1];
            if (!meta || meta.isBlank || meta.hasCode) {
                break;
            }
            if (meta.directives) {
                precedingChain.unshift(meta.directives);
            }
        }

        let acc = null;
        for (const dir of precedingChain) {
            acc = mergeDirectives(acc, dir);
        }

        // 2. Merge inline trailing comment directives on `[startLine, endLine]` (inline wins)
        for (let ln = s; ln <= e; ln++) {
            const meta = lineMeta[ln - 1];
            if (meta?.directives) {
                acc = mergeDirectives(acc, meta.directives);
            }
        }

        return acc;
    };

    return { byLine, getForRange };
}

export function hasActiveDirectives(directives) {
    if (!directives || typeof directives !== 'object') return false;
    return Boolean(
        directives.name ||
        directives.ua ||
        directives.prefix ||
        directives.suffix ||
        directives.include ||
        directives.exclude ||
        directives.dialer ||
        directives.dialerCopy ||
        directives.redirect === 'follow' ||
        directives.passthrough === 'provider' ||
        (directives.headers && Object.keys(directives.headers).length > 0)
    );
}

export function hasPerSourceTransformDirectives(directives) {
    if (!directives || typeof directives !== 'object') return false;
    return Boolean(
        directives.prefix ||
        directives.suffix ||
        directives.include ||
        directives.exclude ||
        directives.dialer
    );
}

export function summarizeDirectivesSafe(directives) {
    if (!hasActiveDirectives(directives)) return null;
    const summary = {};
    if (directives.name) summary.name = directives.name;
    if (directives.ua) summary.ua = directives.ua;
    if (directives.prefix) summary.prefix = directives.prefix;
    if (directives.suffix) summary.suffix = directives.suffix;
    if (directives.include) summary.include = directives.include;
    if (directives.exclude) summary.exclude = directives.exclude;
    if (directives.dialer) {
        summary.dialer = directives.dialer;
        if (directives.dialerCopy) summary.dialerCopy = true;
    }
    if (directives.redirect === 'follow') summary.redirect = 'follow';
    if (directives.passthrough === 'provider') summary.passthrough = 'provider';
    if (directives.headers && Object.keys(directives.headers).length > 0) {
        summary.headerKeys = Object.keys(directives.headers);
    }
    return summary;
}

export function resolveUpstreamUserAgent({ sourceDirectives = null, explicitUa = '', fallbackUa = DEFAULT_UPSTREAM_USER_AGENT } = {}) {
    const perSourceUa = typeof sourceDirectives?.ua === 'string' ? sourceDirectives.ua.trim() : '';
    if (perSourceUa) return perSourceUa;
    const globalUa = typeof explicitUa === 'string' ? explicitUa.trim() : '';
    if (globalUa) return globalUa;
    return fallbackUa || DEFAULT_UPSTREAM_USER_AGENT;
}

function buildSafeMatcher(patternStr) {
    const trimmed = String(patternStr || '').trim();
    if (!trimmed) return null;
    if (trimmed.toLowerCase().startsWith('exact:')) {
        const target = trimmed.slice(6).trim();
        return target ? ((name) => name === target) : null;
    }
    try {
        const re = new RegExp(trimmed, 'i');
        return (name) => re.test(name);
    } catch {
        const lower = trimmed.toLowerCase();
        return (name) => name.toLowerCase().includes(lower);
    }
}

/**
 * Apply per-source `@include`, `@exclude`, `@prefix`, and `@suffix` strictly to
 * one source's proxy list while keeping intra-source `dialer-proxy` / `detour` intact.
 */
export function applyPerSourceTransforms(proxies, directives, {
    getName = (p) => p?.name ?? p?.tag ?? '',
    setName = (p, next) => {
        if (!p) return;
        if ('name' in p || !('tag' in p)) p.name = next;
        if ('tag' in p) p.tag = next;
    },
    getDialer = (p) => p?.['dialer-proxy'] ?? p?.detour ?? '',
    setDialer = (p, next) => {
        if (!p) return;
        if (p['dialer-proxy'] !== undefined) p['dialer-proxy'] = next;
        if (p.detour !== undefined) p.detour = next;
    }
} = {}) {
    if (!Array.isArray(proxies) || proxies.length === 0 || !hasPerSourceTransformDirectives(directives)) {
        return { proxies: Array.isArray(proxies) ? proxies : [], filteredCount: 0 };
    }

    const includeMatcher = directives.include ? buildSafeMatcher(directives.include) : null;
    const excludeMatcher = directives.exclude ? buildSafeMatcher(directives.exclude) : null;

    let working = proxies;
    let filteredCount = 0;

    if (includeMatcher || excludeMatcher) {
        const survived = [];
        for (const p of proxies) {
            const name = String(getName(p) || '').trim();
            if (includeMatcher && !includeMatcher(name)) {
                filteredCount++;
                continue;
            }
            if (excludeMatcher && excludeMatcher(name)) {
                filteredCount++;
                continue;
            }
            survived.push(p);
        }

        if (survived.length < proxies.length) {
            const neededDialers = new Set(survived.map(p => getDialer(p)).filter(Boolean));
            if (neededDialers.size > 0) {
                const survivedSet = new Set(survived);
                working = proxies.filter(p => survivedSet.has(p) || neededDialers.has(getName(p)));
            } else {
                working = survived;
            }
        }
    }

    const prefix = typeof directives.prefix === 'string' ? directives.prefix : '';
    const suffix = typeof directives.suffix === 'string' ? directives.suffix : '';

    if ((prefix || suffix) && working.length > 0) {
        const renamedMap = new Map();
        working = working.map((p) => {
            const clone = { ...p };
            const origName = String(getName(clone) || '').trim();
            if (!origName) return clone;
            let nextName = origName;
            if (prefix && !nextName.startsWith(prefix)) {
                nextName = `${prefix}${nextName}`;
            }
            if (suffix && !nextName.endsWith(suffix)) {
                nextName = `${nextName}${suffix}`;
            }
            if (nextName !== origName) {
                renamedMap.set(origName, nextName);
                setName(clone, nextName);
            }
            return clone;
        });

        if (renamedMap.size > 0) {
            for (const p of working) {
                const dialer = getDialer(p);
                if (dialer && renamedMap.has(dialer)) {
                    setDialer(p, renamedMap.get(dialer));
                }
            }
        }
    }

    const targetDialer = typeof directives.dialer === 'string' ? directives.dialer.trim() : '';
    if (targetDialer && working.length > 0) {
        const assignExplicitDialer = (obj, dialerVal) => {
            if (!obj) return;
            if ('name' in obj || !('tag' in obj)) {
                obj['dialer-proxy'] = dialerVal;
            }
            if ('tag' in obj) {
                obj.detour = dialerVal;
                obj['dialer-proxy'] = dialerVal;
            }
        };
        if (directives.dialerCopy) {
            const expanded = [];
            for (const p of working) {
                expanded.push(p);
                const curName = String(getName(p) || '').trim();
                const curDialer = String(getDialer(p) || '').trim();
                if (!curName || curName === targetDialer || curDialer === targetDialer) {
                    continue;
                }
                const chainedClone = { ...p };
                setName(chainedClone, `${curName} [链式]`);
                assignExplicitDialer(chainedClone, targetDialer);
                expanded.push(chainedClone);
            }
            working = expanded;
        } else {
            working = working.map((p) => {
                const curName = String(getName(p) || '').trim();
                const curDialer = String(getDialer(p) || '').trim();
                if (!curName || curName === targetDialer || curDialer) {
                    return p;
                }
                const clone = { ...p };
                assignExplicitDialer(clone, targetDialer);
                return clone;
            });
        }
    }

    return { proxies: working, filteredCount };
}

function formatDirectiveValue(val) {
    const str = String(val);
    if (/[\s"'#;,]/.test(str)) {
        return `"${str.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
    }
    return str;
}

export function serializeDirectivesTokens(directives) {
    if (!directives || typeof directives !== 'object') return '';
    const parts = [];
    if (directives.name) parts.push(`@name=${formatDirectiveValue(directives.name)}`);
    if (directives.ua) parts.push(`@ua=${formatDirectiveValue(directives.ua)}`);
    if (directives.prefix) parts.push(`@prefix=${formatDirectiveValue(directives.prefix)}`);
    if (directives.suffix) parts.push(`@suffix=${formatDirectiveValue(directives.suffix)}`);
    if (directives.include) parts.push(`@include=${formatDirectiveValue(directives.include)}`);
    if (directives.exclude) parts.push(`@exclude=${formatDirectiveValue(directives.exclude)}`);
    if (directives.dialer) {
        parts.push(`@dialer=${formatDirectiveValue(directives.dialer)}`);
        if (directives.dialerCopy) parts.push('@dialer-copy');
    }
    if (directives.redirect === 'follow') parts.push('@redirect=follow');
    if (directives.passthrough === 'provider') parts.push('@passthrough=provider');
    if (directives.headers && typeof directives.headers === 'object') {
        const headerPairs = Object.entries(directives.headers)
            .filter(([k, v]) => k && v)
            .map(([k, v]) => `${k}: ${v}`)
            .join('; ');
        if (headerPairs) {
            parts.push(`@headers=${formatDirectiveValue(headerPairs)}`);
        }
    }
    return parts.join(' ');
}

function stripRecognizedDirectivesFromComment(commentText) {
    if (!commentText) return '';
    const prefixMatch = commentText.match(/^(\s*(?:\/\/+|#+|;+))\s*/);
    const marker = prefixMatch ? prefixMatch[1].trim() : '#';
    let body = commentText
        .replace(/^\s*(?:\/\*+|\/\/+|#+|;+)\s*/, '')
        .replace(/\s*\*+\/\s*$/, '');

    body = body.replace(/(?:^|[\s,;])@([A-Za-z][A-Za-z0-9_-]*)(?:=(?:"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|[^\s,;]+))?/g, (full, rawKey) => {
        if (!RECOGNIZED_DIRECTIVE_KEYS.has(String(rawKey).toLowerCase())) {
            return full;
        }
        return ' ';
    }).replace(/\s{2,}/g, ' ').trim();

    return body ? `${marker} ${body}` : '';
}

/**
 * Update or clear per-source `@key=value` directives on `targetLine` (1-based)
 * while preserving user free-text comments and removing stale preceding-line duplicates.
 */
export function upsertSourceDirectivesInText(rawInput, targetLine, nextDirectives) {
    if (typeof rawInput !== 'string') return '';
    const rawLines = rawInput.split('\n');
    const idx = Math.max(0, Math.min(rawLines.length - 1, (Number(targetLine) || 1) - 1));
    const { lines } = scanLinesWithComments(rawInput, { mode: 'mixed' });

    // Clean stale recognized directives from contiguous comment-only lines immediately above `targetLine`
    const linesToDrop = new Set();
    for (let p = idx - 1; p >= 0; p--) {
        const toks = lines[p]?.tokens || [];
        const hasCode = toks.some(t => t.type === 'code' && t.text.trim());
        const isBlank = toks.length === 0 || toks.every(t => !t.text.trim());
        if (isBlank || hasCode) break;
        const commentTok = toks.find(t => t.type === 'comment');
        if (commentTok && parseDirectivesFromCommentText(commentTok.text)) {
            const preserved = stripRecognizedDirectivesFromComment(commentTok.text);
            if (preserved) {
                rawLines[p] = lines[p].hasCr ? `${preserved}\r` : preserved;
            } else {
                linesToDrop.add(p);
            }
        }
    }

    const targetMeta = lines[idx] || { tokens: [], hasCr: false };
    const codePart = targetMeta.tokens
        .filter(t => t.type === 'code')
        .map(t => t.text)
        .join('')
        .replace(/[ \t]+$/, '');
    const existingComments = targetMeta.tokens
        .filter(t => t.type === 'comment')
        .map(t => stripRecognizedDirectivesFromComment(t.text))
        .filter(Boolean);

    const serialized = serializeDirectivesTokens(nextDirectives);
    const commentPieces = [];
    if (serialized) commentPieces.push(serialized);
    for (const c of existingComments) {
        commentPieces.push(c.replace(/^(?:\/\/+|#+|;+)\s*/, ''));
    }

    let rebuilt = codePart;
    if (commentPieces.length > 0) {
        const trimmedCode = codePart.trim();
        const isNonHttpUri = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmedCode) && !/^https?:\/\//i.test(trimmedCode);
        const marker = codePart ? (isNonHttpUri ? ' // ' : ' # ') : '# ';
        rebuilt = `${codePart}${marker}${commentPieces.join(' · ')}`;
    }

    rawLines[idx] = targetMeta.hasCr ? `${rebuilt}\r` : rebuilt;
    return rawLines.filter((_, i) => !linesToDrop.has(i)).join('\n');
}
