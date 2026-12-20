import yaml from 'js-yaml';
import { deepCopy } from '../../utils.js';
import { convertYamlProxyToObject } from '../convertYamlProxyToObject.js';
import { convertSurgeProxyToObject } from '../convertSurgeProxyToObject.js';
import { convertSurgeIniToJson } from '../../utils/surgeConfigParser.js';
import { stripCommentsPreservingLines, stripJsoncComments } from '../../utils/commentProcessor.js';

/**
 * Non-proxy outbound types in Sing-Box that should be filtered out from proxies list
 */
const SINGBOX_NON_PROXY_TYPES = new Set(['direct', 'block', 'dns', 'selector', 'urltest']);

/**
 * Sing-Box outbound types that represent proxy groups (should be converted to proxy-groups)
 */
const SINGBOX_GROUP_TYPES = new Set(['selector', 'urltest']);

const IGNORED_CLASH_TOP_SECTIONS = new Set([
    'rules',
    'rule-providers',
    'sub-rules',
    'script',
    'hosts',
    'payload'
]);

const TOP_LEVEL_YAML_KEY_RE = /^([A-Za-z0-9_-]+)[ \t]*:(?:[ \t]|$|#)/;

/**
 * Fast zero-split top-level Clash YAML slicer.
 * Drops massive `rules:` / `rule-providers:` sections (95%+ of typical airport YAML size)
 * before comment scanning or `yaml.load()`, keeping Cloudflare Worker CPU well under 10ms.
 */
export function sliceClashYamlSections(text, { proxiesOnly = false, keepProxyProviders = false } = {}) {
    if (!text || typeof text !== 'string' || text.length < 512) {
        return text;
    }
    const checkRe = keepProxyProviders
        ? /(?:^|\n)(?:proxies|proxy-providers)[ \t]*:/m
        : /(?:^|\n)proxies[ \t]*:/m;
    if (!checkRe.test(text)) {
        return text;
    }

    const len = text.length;
    const chunks = [];
    let keepCurrent = !proxiesOnly;
    let keepRangeStart = keepCurrent ? 0 : -1;
    let sawTargetKey = false;
    let pos = 0;

    while (pos < len) {
        let nlIdx = text.indexOf('\n', pos);
        if (nlIdx === -1) nlIdx = len;

        const firstCode = text.charCodeAt(pos);
        if ((firstCode >= 65 && firstCode <= 90) || (firstCode >= 97 && firstCode <= 122)) {
            const lineSlice = text.slice(pos, Math.min(nlIdx, pos + 64));
            const m = lineSlice.match(TOP_LEVEL_YAML_KEY_RE);
            if (m) {
                const key = m[1].toLowerCase();
                if (key === 'proxies' || (keepProxyProviders && key === 'proxy-providers')) {
                    sawTargetKey = true;
                }

                let nextKeep;
                if (proxiesOnly) {
                    nextKeep = key === 'proxies'
                        || (keepProxyProviders && (key === 'proxy-providers' || key === 'proxy-groups'));
                } else {
                    nextKeep = !IGNORED_CLASH_TOP_SECTIONS.has(key);
                }

                if (keepCurrent && !nextKeep) {
                    if (keepRangeStart >= 0 && pos > keepRangeStart) {
                        chunks.push(text.slice(keepRangeStart, pos));
                    }
                    keepRangeStart = -1;
                } else if (!keepCurrent && nextKeep) {
                    keepRangeStart = pos;
                }
                keepCurrent = nextKeep;
            }
        }

        pos = nlIdx + 1;
    }

    if (!sawTargetKey) {
        return text;
    }
    if (keepCurrent && keepRangeStart >= 0 && keepRangeStart < len) {
        if (keepRangeStart === 0 && chunks.length === 0) {
            return text;
        }
        chunks.push(text.slice(keepRangeStart));
    }
    return chunks.length > 0 ? chunks.join('') : text;
}

/**
 * Fast-path YAML comment cleaner: `js-yaml` natively strips standard `#` comments at C-like speed.
 * Only invoke the character-by-character scanner when non-YAML `/*`, `//`, or `;` comments exist.
 */
export function stripNonStandardYamlCommentsFast(text) {
    if (!text || typeof text !== 'string') return '';
    if (!text.includes('/*') && !/(?:^|[\s,}\]"'])\/\//m.test(text) && !/^[ \t]*;/m.test(text)) {
        return text;
    }
    return stripCommentsPreservingLines(text);
}

/**
 * Try to parse content as Sing-Box JSON (or JSONC with comments) format
 * @param {string} content - The content to parse
 * @returns {object|null} - Parsed result or null if not Sing-Box format
 */
export function parseSingboxJson(content) {
    if (!content || typeof content !== 'string') return null;
    const lead = content.trimStart();
    if (!lead) return null;
    const c0 = lead[0];
    if (c0 !== '{' && c0 !== '/' && c0 !== '#' && c0 !== ';') {
        return null;
    }
    try {
        const cleaned = (c0 === '{' && !lead.includes('//') && !lead.includes('/*') && !lead.includes('#'))
            ? lead
            : stripJsoncComments(content).trim();
        if (!cleaned.startsWith('{')) return null;
        const parsed = JSON.parse(cleaned);
        if (parsed && typeof parsed === 'object' && Array.isArray(parsed.outbounds)) {
            const proxies = parsed.outbounds.filter(o =>
                o && typeof o === 'object' &&
                o.server && o.type &&
                !SINGBOX_NON_PROXY_TYPES.has(o.type)
            );
            if (proxies.length > 0) {
                const { outbounds: _ob, ...configOverrides } = parsed;

                const proxyGroups = parsed.outbounds
                    .filter(o => o && SINGBOX_GROUP_TYPES.has(o.type))
                    .map(o => convertSingboxGroupToClashFormat(o))
                    .filter(g => g != null);

                if (proxyGroups.length > 0) {
                    configOverrides['proxy-groups'] = proxyGroups;
                }

                return {
                    type: 'singboxConfig',
                    proxies,
                    config: Object.keys(configOverrides).length > 0 ? configOverrides : null
                };
            }
        }
    } catch (e) {
        // Not valid JSON
    }
    return null;
}

/**
 * Convert Sing-Box selector/urltest outbound to Clash proxy-group format
 * @param {object} outbound - Sing-Box outbound object
 * @returns {object|null} - Clash proxy-group object
 */
function convertSingboxGroupToClashFormat(outbound) {
    if (!outbound || !outbound.tag || !outbound.type) {
        return null;
    }

    const group = {
        name: outbound.tag,
        type: outbound.type === 'selector' ? 'select' : 'url-test',
        proxies: outbound.outbounds || []
    };

    // Add url-test specific fields
    if (outbound.type === 'urltest') {
        group.url = outbound.url || 'http://www.gstatic.com/generate_204';
        if (outbound.interval) {
            group.interval = parseInterval(outbound.interval);
        } else {
            group.interval = 300;
        }
    }

    return group;
}

/**
 * Parse interval string to seconds
 * @param {string|number} interval - Interval value (e.g., "5m", "300", 300)
 * @returns {number} - Interval in seconds
 */
function parseInterval(interval) {
    if (typeof interval === 'number') {
        return interval;
    }
    if (typeof interval === 'string') {
        const match = interval.match(/^(\d+)(s|m|h)?$/);
        if (match) {
            const value = parseInt(match[1]);
            const unit = match[2] || 's';
            switch (unit) {
                case 'h': return value * 3600;
                case 'm': return value * 60;
                default: return value;
            }
        }
        return parseInt(interval) || 300;
    }
    return 300;
}

/**
 * Try to parse content as Clash YAML format (supporting `//` and `/* ... *\/` comments)
 * @param {string} content - The content to parse
 * @returns {object|null} - Parsed result or null if not Clash format
 */
export function parseClashYaml(content, options = {}) {
    if (!content || typeof content !== 'string') return null;
    if (!content.includes('proxies') && !content.includes('server')) return null;
    try {
        const sliced = sliceClashYamlSections(content, { proxiesOnly: Boolean(options?.proxiesOnly) });
        const cleaned = options?.alreadyCleaned ? sliced : stripNonStandardYamlCommentsFast(sliced);
        const parsed = yaml.load(cleaned);
        if (parsed && typeof parsed === 'object' && Array.isArray(parsed.proxies)) {
            const rawProxies = [];
            const proxies = [];
            for (const rawItem of parsed.proxies) {
                const converted = convertYamlProxyToObject(rawItem);
                if (converted != null) {
                    proxies.push(converted);
                    if (options?.includeRawProxies) {
                        rawProxies.push(rawItem);
                    }
                }
            }
            if (proxies.length > 0) {
                let configOverrides = null;
                if (!options?.proxiesOnly) {
                    const {
                        proxies: _p,
                        rules: _r,
                        'rule-providers': _rp,
                        'sub-rules': _sr,
                        ...rest
                    } = parsed;
                    if (Object.keys(rest).length > 0) {
                        configOverrides = deepCopy(rest);
                    }
                }
                return {
                    type: 'yamlConfig',
                    proxies,
                    ...(options?.includeRawProxies ? { rawProxies } : {}),
                    config: configOverrides
                };
            }
        }
    } catch (e) {
        // Not valid YAML or doesn't have proxies array
    }
    return null;
}

/**
 * Try to parse content as Surge INI format (supporting `#`, `;`, `//`, and `/* ... *\/` comments)
 * @param {string} content - The content to parse
 * @returns {object|null} - Parsed result or null if not Surge format
 */
export function parseSurgeIni(content, options = {}) {
    if (!content || typeof content !== 'string') return null;
    if (!/\[(?:Proxy|General|server_local)\]/i.test(content)) {
        return null;
    }
    const cleaned = options?.alreadyCleaned ? content : stripCommentsPreservingLines(content);
    const hasSurgeSection = /\[(?:Proxy|server_local)\]/i.test(cleaned) ||
        (/\[General\]/i.test(cleaned) && /\[(?:Rule|Remote Rule|filter_local)\]/i.test(cleaned));
    if (!hasSurgeSection) {
        return null;
    }

    try {
        const parsed = convertSurgeIniToJson(cleaned);
        if (parsed && Array.isArray(parsed.proxies) && parsed.proxies.length > 0) {
            const proxies = parsed.proxies
                .map(line => convertSurgeProxyToObject(line))
                .filter(p => p != null);
            if (proxies.length > 0) {
                const { proxies: _p, ...configOverrides } = parsed;

                if (Array.isArray(parsed['proxy-groups']) && parsed['proxy-groups'].length > 0) {
                    const proxyGroups = parsed['proxy-groups']
                        .map(line => parseSurgeProxyGroupLine(line))
                        .filter(g => g != null);
                    if (proxyGroups.length > 0) {
                        configOverrides['proxy-groups'] = proxyGroups;
                    } else {
                        delete configOverrides['proxy-groups'];
                    }
                } else {
                    delete configOverrides['proxy-groups'];
                }

                return {
                    type: 'surgeConfig',
                    proxies,
                    config: Object.keys(configOverrides).length > 0 ? configOverrides : null
                };
            }
        }
    } catch (e) {
        console.warn('Surge INI parsing failed:', e?.message || e);
    }
    return null;
}

/**
 * Parse Surge proxy-group line into Clash-compatible object
 */
function parseSurgeProxyGroupLine(line) {
    if (!line || typeof line !== 'string') {
        return null;
    }

    const match = line.match(/^(.+?)\s*=\s*(\w+[-\w]*)(?:,\s*(.*))?$/);
    if (!match) {
        return null;
    }

    const [, name, type, rest] = match;
    const parts = (rest || '').split(/,\s*/).filter(p => p.trim());

    const proxies = [];
    const extras = {};

    for (const part of parts) {
        const trimmed = part.trim();
        if (trimmed.includes('=')) {
            const eqIndex = trimmed.indexOf('=');
            const key = trimmed.slice(0, eqIndex).trim();
            const value = trimmed.slice(eqIndex + 1).trim();
            extras[key] = value;
        } else if (trimmed) {
            proxies.push(trimmed);
        }
    }

    const group = {
        name: name.trim(),
        type: type.toLowerCase() === 'url-test' ? 'url-test' : 'select',
        proxies
    };

    if (extras.url) {
        group.url = extras.url;
    }
    if (extras.interval) {
        group.interval = parseInt(extras.interval) || 300;
    }

    return group;
}

/**
 * Parse subscription content and extract proxies
 * Tries multiple formats in order: Sing-Box JSON -> Clash YAML -> Surge INI -> Line-by-line
 *
 * @param {string} content - The decoded subscription content
 * @param {object} [options] - Optional `{ proxiesOnly, includeRawProxies, alreadyCleaned }`
 * @returns {object|string[]} - Parsed config object or array of lines
 */
export function parseSubscriptionContent(content, options = {}) {
    if (!content || typeof content !== 'string') {
        return [];
    }

    const trimmedRaw = content.trim();
    if (!trimmedRaw) {
        return [];
    }

    const singboxResult = parseSingboxJson(content);
    if (singboxResult) {
        return singboxResult;
    }

    const clashResult = parseClashYaml(content, options);
    if (clashResult) {
        return clashResult;
    }

    const surgeResult = parseSurgeIni(content, options);
    if (surgeResult) {
        return surgeResult;
    }

    const cleaned = options?.alreadyCleaned ? content : stripCommentsPreservingLines(content);
    const trimmed = cleaned.trim();
    if (!trimmed) return [];
    return trimmed.split('\n').map(line => line.trim()).filter(Boolean);
}
