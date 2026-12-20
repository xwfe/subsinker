const URI_SCHEME_PREFIX_RE = /^([a-z][a-z0-9+.-]*):\/\//i;
const SURGE_ASSIGN_LOOKAHEAD_RE = /^(?:(?:shadowsocks|vmess|trojan|http|socks5)\s*=\s*[^=\r\n]+:|\s*[^=;{\[\r\n]+=\s*(?:ss|shadowsocks|ssr|shadowsocksr|vmess|trojan|tuic|hysteria2|hy2|socks5|socks5-tls|http|https|snell)\s*,)/i;

/**
 * Tokenize multi-line editor input into per-line `code` and `comment` spans.
 *
 * Supported traditional comment styles:
 * - Single-line comments: `# ...`, `// ...`, `; ...` (full-line, plus context-safe
 *   trailing `// ...` and `# ...` comments without breaking URI schemes `://`,
 *   proxy `#remark` fragments, Base64 payloads containing `//`, SIP002 `;obfs=`,
 *   `exact:` rules containing `#`, Surge node names containing `#`, or quoted strings).
 * - Multi-line & inline block comments: `/* ... *\/` (across multiple lines or inline).
 */
export function scanLinesWithComments(rawText, { mode = 'mixed' } = {}) {
    if (!rawText || typeof rawText !== 'string') {
        return { lines: [], hasUnclosedBlock: false, hasComments: false };
    }

    const rawLines = rawText.split('\n');
    const lines = [];
    let inBlockComment = false;
    let hasComments = false;

    for (let lineIdx = 0; lineIdx < rawLines.length; lineIdx++) {
        const fullLine = rawLines[lineIdx];
        const hasCr = fullLine.endsWith('\r');
        const line = hasCr ? fullLine.slice(0, -1) : fullLine;
        const tokens = [];

        let codeBuf = '';
        let inQuote = null;
        let hasActiveCode = false;
        let isUriLine = false;
        let isHttpUriLine = false;
        let isExactRuleLine = false;
        let isSurgeLine = false;
        let seenEqualsOnLine = false;

        const flushCode = () => {
            if (codeBuf.length > 0) {
                tokens.push({ type: 'code', text: codeBuf });
                codeBuf = '';
            }
        };

        let i = 0;
        while (i < line.length) {
            if (inBlockComment) {
                hasComments = true;
                const closeIdx = line.indexOf('*/', i);
                if (closeIdx === -1) {
                    tokens.push({ type: 'comment', kind: 'block', text: line.slice(i) });
                    i = line.length;
                    break;
                }
                tokens.push({ type: 'comment', kind: 'block', text: line.slice(i, closeIdx + 2) });
                i = closeIdx + 2;
                inBlockComment = false;
                continue;
            }

            const ch = line[i];
            const next = i + 1 < line.length ? line[i + 1] : '';
            const prev = i > 0 ? line[i - 1] : '';

            if (inQuote) {
                if (ch === '\\' && i + 1 < line.length) {
                    codeBuf += line.slice(i, i + 2);
                    i += 2;
                    continue;
                }
                codeBuf += ch;
                if (ch === inQuote) {
                    inQuote = null;
                }
                i += 1;
                continue;
            }

            // 1. Multi-line / inline block comment `/* ... */`
            if (ch === '/' && next === '*') {
                const canStartBlock = !hasActiveCode
                    || (isUriLine ? (prev === ' ' || prev === '\t') : true);
                if (canStartBlock) {
                    flushCode();
                    hasComments = true;
                    const closeIdx = line.indexOf('*/', i + 2);
                    if (closeIdx === -1) {
                        tokens.push({ type: 'comment', kind: 'block', text: line.slice(i) });
                        inBlockComment = true;
                        i = line.length;
                        break;
                    }
                    tokens.push({ type: 'comment', kind: 'block', text: line.slice(i, closeIdx + 2) });
                    i = closeIdx + 2;
                    continue;
                }
            }

            // 2. Single-line `// ...` comment
            if (ch === '/' && next === '/') {
                const prevAllowsSlashComment = !hasActiveCode
                    || prev === ' '
                    || prev === '\t'
                    || (!isUriLine && (prev === ',' || prev === '}' || prev === ']' || prev === '"' || prev === "'"));
                if (prevAllowsSlashComment) {
                    flushCode();
                    hasComments = true;
                    tokens.push({ type: 'comment', kind: 'line', text: line.slice(i) });
                    i = line.length;
                    break;
                }
            }

            // 3. Single-line `# ...` comment
            if (ch === '#') {
                let canStartHashComment = false;
                if (!hasActiveCode) {
                    canStartHashComment = true;
                } else if (mode === 'json') {
                    canStartHashComment = prev === ' ' || prev === '\t' || prev === ',' || prev === '}' || prev === ']';
                } else if (isExactRuleLine) {
                    canStartHashComment = false;
                } else if (isUriLine) {
                    canStartHashComment = isHttpUriLine && (prev === ' ' || prev === '\t');
                } else if (isSurgeLine && !seenEqualsOnLine) {
                    canStartHashComment = false;
                } else {
                    canStartHashComment = prev === ' ' || prev === '\t' || prev === ',' || prev === '}' || prev === ']';
                }

                if (canStartHashComment) {
                    flushCode();
                    hasComments = true;
                    tokens.push({ type: 'comment', kind: 'line', text: line.slice(i) });
                    i = line.length;
                    break;
                }
            }

            // 4. Single-line `; ...` comment (INI / Surge full-line style)
            if (ch === ';' && !hasActiveCode) {
                flushCode();
                hasComments = true;
                tokens.push({ type: 'comment', kind: 'line', text: line.slice(i) });
                i = line.length;
                break;
            }

            // Active non-comment character
            if (!hasActiveCode && ch !== ' ' && ch !== '\t') {
                hasActiveCode = true;
                const restFromHere = line.slice(i);
                const uriMatch = restFromHere.match(URI_SCHEME_PREFIX_RE);
                if (uriMatch) {
                    isUriLine = true;
                    const schemeLower = uriMatch[1].toLowerCase();
                    isHttpUriLine = schemeLower === 'http' || schemeLower === 'https';
                } else if (restFromHere.toLowerCase().startsWith('exact:')) {
                    isExactRuleLine = true;
                } else if (SURGE_ASSIGN_LOOKAHEAD_RE.test(restFromHere)) {
                    isSurgeLine = true;
                }
            }

            if (ch === '=') {
                seenEqualsOnLine = true;
            }

            if (!isUriLine && !isExactRuleLine && (ch === '"' || ch === "'")) {
                const isMidWordApostrophe = ch === "'" && prev && /[A-Za-z0-9_]/.test(prev);
                if (!isMidWordApostrophe) {
                    inQuote = ch;
                }
            }

            codeBuf += ch;
            i += 1;
        }

        flushCode();
        lines.push({ tokens, hasCr });
    }

    return {
        lines,
        hasUnclosedBlock: inBlockComment,
        hasComments
    };
}

/**
 * Strip single-line (`#`, `//`, `;`) and multi-line (`/* ... *\/`) comments while
 * preserving exact 1-to-1 line breaks (`\n`) and leading YAML indentation so
 * 1-based line numbers (`startLine` / `endLine`) always match the raw editor text.
 */
export function stripCommentsPreservingLines(rawText, options = {}) {
    if (!rawText || typeof rawText !== 'string') return '';
    const { lines, hasComments } = scanLinesWithComments(rawText, options);
    if (!hasComments) return rawText;

    const strippedLines = lines.map(({ tokens, hasCr }) => {
        let acc = '';
        let removedComment = false;
        for (const tok of tokens) {
            if (tok.type !== 'code') {
                removedComment = true;
                continue;
            }
            let chunk = tok.text;
            if ((acc.endsWith(' ') || (acc === '' && removedComment)) && chunk.startsWith(' ')) {
                chunk = chunk.slice(1);
            }
            acc += chunk;
        }
        const cleaned = acc.replace(/[ \t]+$/, '');
        return hasCr ? `${cleaned}\r` : cleaned;
    });

    return strippedLines.join('\n');
}

/**
 * Strip JSONC comments (`//`, `#`, `;`, `/* ... *\/`) and trailing commas outside
 * JSON string literals while preserving line numbers for clear syntax error reporting.
 */
export function stripJsoncComments(rawText) {
    const withoutComments = stripCommentsPreservingLines(rawText, { mode: 'json' });
    if (!withoutComments) return '';

    let out = '';
    let inString = false;
    let i = 0;
    while (i < withoutComments.length) {
        const ch = withoutComments[i];
        if (inString) {
            if (ch === '\\' && i + 1 < withoutComments.length) {
                out += withoutComments.slice(i, i + 2);
                i += 2;
                continue;
            }
            if (ch === '"') {
                inString = false;
            }
            out += ch;
            i += 1;
            continue;
        }
        if (ch === '"') {
            inString = true;
            out += ch;
            i += 1;
            continue;
        }
        if (ch === ',') {
            let look = i + 1;
            while (look < withoutComments.length && /\s/.test(withoutComments[look])) {
                look++;
            }
            if (look < withoutComments.length && (withoutComments[look] === '}' || withoutComments[look] === ']')) {
                i += 1;
                continue;
            }
        }
        out += ch;
        i += 1;
    }
    return out;
}

const COMPACT_RECOGNIZED_DIRECTIVE_KEYS = new Set([
    'ua', 'user-agent', 'user_agent',
    'name', 'alias', 'tag',
    'prefix', 'suffix',
    'replace', 'rename', 'naming', 'template',
    'include', 'filter',
    'exclude', 'exclude-filter', 'exclude_filter',
    'redirect', 'follow-redirect', 'follow_redirect',
    'passthrough', 'provider', 'mode',
    'headers', 'header',
    'dialer', 'dialer-proxy', 'dialer_proxy', 'relay', 'detour',
    'dialer-copy', 'dialer_copy', 'relay-copy', 'relay_copy'
]);

const COMPACT_BOOLEAN_FLAG_DIRECTIVES = new Set([
    'redirect', 'follow-redirect', 'follow_redirect',
    'passthrough', 'provider',
    'dialer-copy', 'dialer_copy', 'relay-copy', 'relay_copy'
]);

function extractDirectiveTokensFromComments(commentTokens) {
    const found = [];
    if (!Array.isArray(commentTokens) || commentTokens.length === 0) return found;
    const re = /(?:^|[\s,;])@([A-Za-z][A-Za-z0-9_-]*)(?:=((?:"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|[^\s,;]+)))?/g;
    for (const tok of commentTokens) {
        if (!tok || tok.kind === 'block') continue;
        const raw = tok.text || '';
        if (!raw || !raw.includes('@')) continue;
        const body = raw
            .replace(/^\s*(?:\/\*+|\/\/+|#+|;+)\s*/, '')
            .replace(/\s*\*+\/\s*$/, '');
        re.lastIndex = 0;
        let m;
        while ((m = re.exec(body)) !== null) {
            const key = String(m[1] || '');
            const lower = key.toLowerCase();
            if (!COMPACT_RECOGNIZED_DIRECTIVE_KEYS.has(lower)) continue;
            if (m[2] === undefined && !COMPACT_BOOLEAN_FLAG_DIRECTIVES.has(lower)) continue;
            found.push(m[2] !== undefined ? `@${key}=${m[2]}` : `@${key}`);
        }
    }
    return found;
}

/**
 * Strip all pure comments (`#`, `//`, `;`, `/* ... *\/`), blank lines, trailing whitespace,
 * and orphaned `@directives`, while preserving active code, recognized per-source `@directives`,
 * minifying whole-document JSONC configs, and building a 1-based `lineMap` back to raw editor lines.
 */
export function compactMixedInputWithLineMap(rawText) {
    if (!rawText || typeof rawText !== 'string') {
        return { compacted: '', lineMap: [] };
    }
    const { lines } = scanLinesWithComments(rawText, { mode: 'mixed' });
    if (lines.length === 0) {
        return { compacted: '', lineMap: [] };
    }

    const lineInfos = lines.map(({ tokens }, idx) => {
        let acc = '';
        let removedComment = false;
        const commentTokens = [];
        for (const tok of tokens) {
            if (tok.type !== 'code') {
                removedComment = true;
                commentTokens.push(tok);
                continue;
            }
            let chunk = tok.text;
            if ((acc.endsWith(' ') || (acc === '' && removedComment)) && chunk.startsWith(' ')) {
                chunk = chunk.slice(1);
            }
            acc += chunk;
        }
        const codePart = acc.replace(/[ \t]+$/, '');
        const dirTokens = extractDirectiveTokensFromComments(commentTokens);
        const hasCode = codePart.trim().length > 0;
        const isBlank = tokens.length === 0 || tokens.every(t => !t.text.trim());
        return {
            rawLine: idx + 1,
            codePart,
            dirTokens,
            hasCode,
            isBlank
        };
    });

    const hasAnyDirectives = lineInfos.some(info => info.dirTokens.length > 0);
    const activeCodeLines = lineInfos.filter(info => info.hasCode);
    if (activeCodeLines.length === 0) {
        return { compacted: '', lineMap: [] };
    }

    // Whole-document JSON/JSONC fast path: minify multi-line Sing-Box JSONC into a single compact line
    if (!hasAnyDirectives) {
        const firstTrimmed = activeCodeLines[0].codePart.trim();
        const lastTrimmed = activeCodeLines[activeCodeLines.length - 1].codePart.trim();
        if (
            (firstTrimmed.startsWith('{') && lastTrimmed.endsWith('}')) ||
            (firstTrimmed.startsWith('[') && lastTrimmed.endsWith(']'))
        ) {
            try {
                const jsonCleaned = stripJsoncComments(rawText);
                const parsed = JSON.parse(jsonCleaned);
                if (parsed && typeof parsed === 'object') {
                    return {
                        compacted: JSON.stringify(parsed),
                        lineMap: [{
                            startLine: activeCodeLines[0].rawLine,
                            endLine: activeCodeLines[activeCodeLines.length - 1].rawLine
                        }]
                    };
                }
            } catch {
                // Not a standalone JSONC document; fall through to line-level compaction.
            }
        }
    }

    const outLines = [];
    const lineMap = [];
    let pendingDirs = [];

    for (const info of lineInfos) {
        if (info.isBlank) {
            pendingDirs = [];
            continue;
        }
        if (!info.hasCode) {
            if (info.dirTokens.length > 0) {
                pendingDirs.push(...info.dirTokens);
            }
            continue;
        }

        const trimmed = info.codePart.trim();
        const isStandaloneSingleLine =
            URI_SCHEME_PREFIX_RE.test(trimmed) ||
            SURGE_ASSIGN_LOOKAHEAD_RE.test(trimmed) ||
            (trimmed.startsWith('{') && trimmed.replace(/,\s*$/, '').endsWith('}'));
        const isIndentedContinuation = /^\s+\S/.test(info.codePart) && !isStandaloneSingleLine;
        const cleanCode = isStandaloneSingleLine ? trimmed : info.codePart;

        if (!isIndentedContinuation) {
            const combinedDirs = [...pendingDirs, ...info.dirTokens];
            pendingDirs = [];
            if (combinedDirs.length > 0) {
                outLines.push(`# ${combinedDirs.join(' ')}`);
                lineMap.push({ startLine: info.rawLine, endLine: info.rawLine });
            }
            outLines.push(cleanCode);
            lineMap.push({ startLine: info.rawLine, endLine: info.rawLine });
        } else {
            const inlineSuffix = info.dirTokens.length > 0 ? ` # ${info.dirTokens.join(' ')}` : '';
            outLines.push(`${cleanCode}${inlineSuffix}`);
            lineMap.push({ startLine: info.rawLine, endLine: info.rawLine });
        }
    }

    return {
        compacted: outLines.join('\n'),
        lineMap
    };
}

export function compactMixedInput(rawText) {
    return compactMixedInputWithLineMap(rawText).compacted;
}

/**
 * Strip all comments and blank lines from exclude rules and deduplicate identical lines.
 */
export function compactExcludeRules(rawExclude) {
    if (!rawExclude || typeof rawExclude !== 'string') return '';
    const stripped = stripCommentsPreservingLines(rawExclude, { mode: 'exclude' });
    const seen = new Set();
    const out = [];
    for (const line of stripped.split(/\r?\n/)) {
        const trimmed = line.trim();
        if (!trimmed || seen.has(trimmed)) continue;
        seen.add(trimmed);
        out.push(trimmed);
    }
    return out.join('\n');
}

export function compactYamlText(rawYaml) {
    if (!rawYaml || typeof rawYaml !== 'string') return '';
    const stripped = stripCommentsPreservingLines(rawYaml, { mode: 'mixed' });
    return stripped
        .split(/\r?\n/)
        .map(line => line.replace(/[ \t]+$/, ''))
        .filter(line => line.trim().length > 0)
        .join('\n');
}
