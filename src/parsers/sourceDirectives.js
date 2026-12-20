import { parseCountryFromNodeName } from '../utils.js';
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
    'replace',
    'rename',
    'naming',
    'template',
    'include',
    'filter',
    'exclude',
    'redirect',
    'passthrough',
    'provider',
    'expand-providers',
    'expand_providers',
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

const PROTOCOL_TEMPLATE_LABELS = {
    shadowsocks: 'SS',
    ss: 'SS',
    ssr: 'SSR',
    vmess: 'VMess',
    vless: 'VLESS',
    trojan: 'Trojan',
    hysteria2: 'Hysteria2',
    hy2: 'Hysteria2',
    hysteria: 'Hysteria',
    tuic: 'TUIC',
    anytls: 'AnyTLS',
    socks: 'SOCKS5',
    socks5: 'SOCKS5',
    http: 'HTTP',
    https: 'HTTPS',
    wireguard: 'WireGuard',
    wg: 'WireGuard',
    snell: 'Snell',
    mieru: 'Mieru',
    sudoku: 'Sudoku',
    masque: 'Masque',
    ssh: 'SSH'
};

function formatCanonicalProtocol(rawType) {
    const key = String(rawType || '').trim().toLowerCase();
    return PROTOCOL_TEMPLATE_LABELS[key] || (key ? key.toUpperCase() : 'PROXY');
}

function normalizeDirectiveKey(rawKey) {
    const k = String(rawKey || '').trim().toLowerCase();
    if (k === 'user-agent') return 'ua';
    if (k === 'alias') return 'name';
    if (k === 'naming' || k === 'template') return 'rename';
    if (k === 'filter') return 'include';
    if (k === 'provider') return 'passthrough';
    if (k === 'expand-providers' || k === 'expand_providers') return 'expandProviders';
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
        } else if (key === 'expandProviders') {
            const norm = hasExplicitVal ? val.trim().toLowerCase() : 'true';
            if (norm === 'true' || norm === '1' || norm === 'yes' || norm === 'on') {
                found.expandProviders = true;
            } else if (norm === 'false' || norm === '0' || norm === 'no' || norm === 'off') {
                found.expandProviders = false;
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
        } else if (key === 'prefix' || key === 'suffix' || key === 'replace' || key === 'rename') {
            // Preserve intentional spaces inside quoted prefix/suffix/replace/rename
            if (val.length > 0 && !/[\r\n]/.test(val)) {
                found[key] = (key === 'replace' && found.replace)
                    ? `${found.replace};;${val}`
                    : val;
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
            } else if (k === 'replace' && merged.replace && v) {
                merged.replace = `${merged.replace};;${v}`;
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
        directives.replace ||
        directives.rename ||
        directives.include ||
        directives.exclude ||
        directives.dialer ||
        directives.dialerCopy ||
        directives.redirect === 'follow' ||
        directives.passthrough === 'provider' ||
        directives.expandProviders === true ||
        (directives.headers && Object.keys(directives.headers).length > 0)
    );
}

export function hasPerSourceTransformDirectives(directives) {
    if (!directives || typeof directives !== 'object') return false;
    return Boolean(
        directives.prefix ||
        directives.suffix ||
        directives.replace ||
        directives.rename ||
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
    if (directives.replace) summary.replace = directives.replace;
    if (directives.rename) summary.rename = directives.rename;
    if (directives.include) summary.include = directives.include;
    if (directives.exclude) summary.exclude = directives.exclude;
    if (directives.dialer) {
        summary.dialer = directives.dialer;
        if (directives.dialerCopy) summary.dialerCopy = true;
    }
    if (directives.redirect === 'follow') summary.redirect = 'follow';
    if (directives.passthrough === 'provider') summary.passthrough = 'provider';
    if (directives.expandProviders === true) summary.expandProviders = true;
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
 * Compile `;;`- or newline-separated replacement rules (`pattern=>replacement` or `pattern->replacement`,
 * or bare `pattern` to delete matched text). Supports regex capture groups (`$1`, `$2`) and `exact:` literal matching.
 */
export function compileReplaceRules(replaceSpec) {
    if (!replaceSpec || typeof replaceSpec !== 'string') return [];
    const segments = replaceSpec.split(/(?:;;|\r?\n)+/);
    const compiled = [];

    for (const rawSeg of segments) {
        const trimmedCheck = rawSeg.trim();
        if (!trimmedCheck || trimmedCheck.startsWith('#') || trimmedCheck.startsWith('//')) {
            continue;
        }
        const arrowIdx = rawSeg.indexOf('=>');
        const dashArrowIdx = arrowIdx < 0 ? rawSeg.indexOf('->') : -1;
        const sepIdx = arrowIdx >= 0 ? arrowIdx : dashArrowIdx;

        const rawPattern = sepIdx >= 0 ? rawSeg.slice(0, sepIdx) : rawSeg;
        const rawReplacement = sepIdx >= 0 ? rawSeg.slice(sepIdx + 2) : '';
        const pattern = rawPattern.trim() ? rawPattern.replace(/^\s+/, '') : rawPattern;
        if (!pattern) continue;

        if (pattern.toLowerCase().startsWith('exact:')) {
            const literal = pattern.slice(6);
            if (literal) {
                compiled.push((str) => str.split(literal).join(rawReplacement));
            }
            continue;
        }

        if (pattern.length <= 240) {
            try {
                const re = new RegExp(pattern, 'gi');
                compiled.push((str) => str.replace(re, rawReplacement));
                continue;
            } catch {
                // Fall back to literal replacement when regex syntax is invalid.
            }
        }
        compiled.push((str) => str.split(pattern).join(rawReplacement));
    }

    return compiled;
}

export function applyReplaceRulesToName(name, compiledRules = []) {
    if (!name || typeof name !== 'string' || !Array.isArray(compiledRules) || compiledRules.length === 0) {
        return name;
    }
    let cur = name;
    for (const fn of compiledRules) {
        cur = fn(cur);
    }
    const cleaned = cur.trim();
    return cleaned || name;
}

const TEMPLATE_TOKEN_RE = /\$(?:\{([A-Za-z][A-Za-z0-9]*)(?::(\d+))?\}|([A-Za-z]+?)(?::(\d+)|(0\d+))?(?![A-Za-z0-9]))/g;
const DUP_SENTINEL_RE = /([-_\s·.]?)\x00DUP:(\d+)\x00/g;

function renderNodeTemplatePass1(template, vars) {
    return template.replace(TEMPLATE_TOKEN_RE, (full, braceName, bracePad, bareName, bareColonPad, bareZeroPad) => {
        const rawVar = (braceName || bareName || '').toLowerCase();
        const padStr = bracePad || bareColonPad || (bareZeroPad ? String(bareZeroPad.length) : '');
        const padWidth = padStr ? Math.min(6, Math.max(0, parseInt(padStr, 10) || 0)) : 0;

        switch (rawVar) {
            case 'flag':
            case 'emoji':
                return vars.flag;
            case 'country':
            case 'region':
                return vars.countryZh;
            case 'countryen':
                return vars.countryEn;
            case 'countrycode':
            case 'code':
                return vars.countryCode;
            case 'protocol':
            case 'type':
                return vars.protocol;
            case 'source':
                return vars.source;
            case 'name':
                return vars.name;
            case 'origname':
                return vars.origName;
            case 'index':
            case 'num': {
                const s = String(vars.index);
                return padWidth > 0 ? s.padStart(padWidth, '0') : s;
            }
            case 'dupindex':
                return `\x00DUP:${padWidth}\x00`;
            default:
                return full;
        }
    });
}

/**
 * Apply `@replace`, `@prefix`, `@suffix`, and `@rename` (with `$Flag`, `$Country`,
 * `$CountryCode`, `$Protocol`, `$Source`, `$Name`, `$OrigName`, `$Index`, and smart
 * per-duplicate-group `$DupIndex`) while keeping `dialer-proxy` / `detour` intact.
 */
export function applyNodeNamingTransforms(proxies, {
    replace = '',
    prefix = '',
    suffix = '',
    rename = '',
    sourceName = '',
    getName = (p) => p?.name ?? p?.tag ?? '',
    setName = (p, next) => {
        if (!p) return;
        if ('name' in p || !('tag' in p)) p.name = next;
        if ('tag' in p) p.tag = next;
    },
    getOrigName = (p) => p?.name ?? p?.tag ?? '',
    getProtocol = (p) => p?.type ?? p?.protocol ?? '',
    getDialer = (p) => p?.['dialer-proxy'] ?? p?.detour ?? '',
    setDialer = (p, next) => {
        if (!p) return;
        if (p['dialer-proxy'] !== undefined) p['dialer-proxy'] = next;
        if (p.detour !== undefined) p.detour = next;
    }
} = {}) {
    if (!Array.isArray(proxies) || proxies.length === 0) {
        return { proxies: Array.isArray(proxies) ? proxies : [], renamedMap: new Map() };
    }

    const compiledReplace = compileReplaceRules(replace);
    const hasPrefix = typeof prefix === 'string' && prefix.length > 0;
    const hasSuffix = typeof suffix === 'string' && suffix.length > 0;
    const renameTpl = typeof rename === 'string' ? rename.trim() : '';

    if (compiledReplace.length === 0 && !hasPrefix && !hasSuffix && !renameTpl) {
        return { proxies, renamedMap: new Map() };
    }

    const staged = proxies.map((p, idx) => {
        const clone = { ...p };
        const beforeName = String(getName(clone) || '').trim();
        const rawOrig = String(getOrigName(clone) || beforeName).trim();
        let cur = beforeName;
        if (cur && compiledReplace.length > 0) {
            cur = applyReplaceRulesToName(cur, compiledReplace);
        }
        if (cur && hasPrefix && !cur.startsWith(prefix)) {
            cur = `${prefix}${cur}`;
        }
        if (cur && hasSuffix && !cur.endsWith(suffix)) {
            cur = `${cur}${suffix}`;
        }
        return { clone, beforeName, rawOrig, stageName: cur, index1: idx + 1 };
    });

    if (renameTpl) {
        const pass1Items = staged.map((item) => {
            const country = parseCountryFromNodeName(item.stageName) || parseCountryFromNodeName(item.rawOrig);
            const vars = {
                flag: country?.emoji || '🌐',
                countryZh: country?.zhName || country?.aliases?.[0] || country?.name || '其他',
                countryEn: country?.name || 'Other',
                countryCode: country?.code || 'UN',
                protocol: formatCanonicalProtocol(getProtocol(item.clone)),
                source: sourceName || '',
                name: item.stageName,
                origName: item.rawOrig,
                index: item.index1
            };
            const pass1 = renderNodeTemplatePass1(renameTpl, vars);
            const groupKey = pass1.replace(DUP_SENTINEL_RE, '').replace(/\s{2,}/g, ' ').trim();
            return { pass1, groupKey };
        });

        const groupTotals = new Map();
        for (const p1 of pass1Items) {
            groupTotals.set(p1.groupKey, (groupTotals.get(p1.groupKey) || 0) + 1);
        }

        const groupCurrent = new Map();
        pass1Items.forEach((p1, idx) => {
            const total = groupTotals.get(p1.groupKey) || 1;
            const seq = (groupCurrent.get(p1.groupKey) || 0) + 1;
            groupCurrent.set(p1.groupKey, seq);

            const rendered = p1.pass1.replace(DUP_SENTINEL_RE, (_m, sep, widthStr) => {
                if (total <= 1) return '';
                const width = parseInt(widthStr, 10) || 0;
                const numStr = width > 0 ? String(seq).padStart(width, '0') : String(seq);
                return `${sep || '-'}${numStr}`;
            }).replace(/\s{2,}/g, ' ').trim();

            staged[idx].stageName = rendered || staged[idx].stageName || staged[idx].beforeName;
        });
    }

    // Disambiguate any duplicate names produced by @rename / @replace so downstream configs never collide
    const finalCounts = new Map();
    for (const item of staged) {
        if (item.stageName) {
            finalCounts.set(item.stageName, (finalCounts.get(item.stageName) || 0) + 1);
        }
    }
    if ([...finalCounts.values()].some(c => c > 1)) {
        const seen = new Map();
        const usedAll = new Set();
        for (const item of staged) {
            const base = item.stageName;
            if (!base || (finalCounts.get(base) || 0) <= 1) {
                if (base) usedAll.add(base);
                continue;
            }
            let seq = (seen.get(base) || 0) + 1;
            seen.set(base, seq);
            if (!renameTpl && seq === 1 && !usedAll.has(base)) {
                usedAll.add(base);
                continue;
            }
            const sep = renameTpl ? '-' : ' ';
            let candidate = `${base}${sep}${seq}`;
            while (usedAll.has(candidate)) {
                seq += 1;
                candidate = `${base}${sep}${seq}`;
            }
            item.stageName = candidate;
            usedAll.add(candidate);
        }
    }

    const renamedMap = new Map();
    const outProxies = staged.map(({ clone, beforeName, stageName }) => {
        if (beforeName && stageName && stageName !== beforeName) {
            if (!renamedMap.has(beforeName)) {
                renamedMap.set(beforeName, stageName);
            }
            setName(clone, stageName);
        }
        return clone;
    });

    if (renamedMap.size > 0) {
        for (const p of outProxies) {
            const dialer = getDialer(p);
            if (dialer && renamedMap.has(dialer)) {
                setDialer(p, renamedMap.get(dialer));
            }
        }
    }

    return { proxies: outProxies, renamedMap };
}

/**
 * Apply per-source `@include`, `@exclude`, `@replace`, `@prefix`, `@suffix`, `@rename`,
 * and `@dialer` strictly to one source's proxy list while keeping intra-source `dialer-proxy` / `detour` intact.
 */
export function applyPerSourceTransforms(proxies, directives, {
    sourceName = '',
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

    const hasNamingOps = Boolean(directives.replace || directives.prefix || directives.suffix || directives.rename);
    if (hasNamingOps && working.length > 0) {
        const effectiveSourceName = directives.name || sourceName || '';
        const { proxies: named } = applyNodeNamingTransforms(working, {
            replace: typeof directives.replace === 'string' ? directives.replace : '',
            prefix: typeof directives.prefix === 'string' ? directives.prefix : '',
            suffix: typeof directives.suffix === 'string' ? directives.suffix : '',
            rename: typeof directives.rename === 'string' ? directives.rename : '',
            sourceName: effectiveSourceName,
            getName,
            setName,
            getOrigName: getName,
            getDialer,
            setDialer
        });
        working = named;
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
    if (directives.replace) parts.push(`@replace=${formatDirectiveValue(directives.replace)}`);
    if (directives.prefix) parts.push(`@prefix=${formatDirectiveValue(directives.prefix)}`);
    if (directives.suffix) parts.push(`@suffix=${formatDirectiveValue(directives.suffix)}`);
    if (directives.rename) parts.push(`@rename=${formatDirectiveValue(directives.rename)}`);
    if (directives.include) parts.push(`@include=${formatDirectiveValue(directives.include)}`);
    if (directives.exclude) parts.push(`@exclude=${formatDirectiveValue(directives.exclude)}`);
    if (directives.dialer) {
        parts.push(`@dialer=${formatDirectiveValue(directives.dialer)}`);
        if (directives.dialerCopy) parts.push('@dialer-copy');
    }
    if (directives.redirect === 'follow') parts.push('@redirect=follow');
    if (directives.passthrough === 'provider') parts.push('@passthrough=provider');
    if (directives.expandProviders === true) parts.push('@expand-providers');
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
