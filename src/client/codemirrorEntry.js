import { Compartment, EditorSelection, EditorState, StateEffect, Transaction } from '@codemirror/state';
import {
    Decoration,
    EditorView,
    ViewPlugin,
    WidgetType,
    crosshairCursor,
    drawSelection,
    dropCursor,
    highlightActiveLine,
    highlightActiveLineGutter,
    highlightSpecialChars,
    keymap,
    lineNumbers,
    placeholder as cmPlaceholder,
    rectangularSelection
} from '@codemirror/view';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import {
    HighlightStyle,
    StreamLanguage,
    bracketMatching,
    foldGutter,
    foldKeymap,
    foldService,
    indentOnInput,
    syntaxHighlighting
} from '@codemirror/language';
import { highlightSelectionMatches, searchKeymap } from '@codemirror/search';
import { yaml as yamlLang } from '@codemirror/lang-yaml';
import { tags } from '@lezer/highlight';

const URI_SCHEME_RE = /^([a-z][a-z0-9+.-]*):\/\//i;
const SURGE_LINE_RE = /^(?:[^=;{\[\r\n]+=\s*(?:ss|shadowsocks|ssr|shadowsocksr|vmess|trojan|tuic|hysteria2|hy2|socks5|socks5-tls|http|https|snell)\s*,|(?:shadowsocks|vmess|trojan|http|socks5)\s*=\s*[^,\s]+:\d+\s*,)/i;
const BASE64_BLOCK_RE = /^[A-Za-z0-9+/_-]{20,}={0,2}$/;

function createBlockScannerState() {
    return {
        inBlockComment: false,
        lineStarted: false,
        hasActiveCode: false,
        isUriLine: false,
        isHttpUriLine: false,
        isExactRuleLine: false,
        isSurgeLine: false,
        seenEqualsOnLine: false,
        inUriFragment: false
    };
}

function resetLineFlags(state) {
    state.lineStarted = true;
    state.hasActiveCode = false;
    state.isUriLine = false;
    state.isHttpUriLine = false;
    state.isExactRuleLine = false;
    state.isSurgeLine = false;
    state.seenEqualsOnLine = false;
    state.inUriFragment = false;
}

function consumeBlockComment(stream, state) {
    while (!stream.eol()) {
        if (stream.match('*/')) {
            state.inBlockComment = false;
            return 'comment';
        }
        stream.next();
    }
    return 'comment';
}

function findInlineCommentBoundaryOnFragment(rest) {
    for (let i = 0; i < rest.length - 1; i++) {
        const ch = rest[i];
        if (ch !== ' ' && ch !== '\t') continue;
        const nextTwo = rest.slice(i + 1, i + 3);
        if (nextTwo === '//' || nextTwo === '/*') {
            return i;
        }
    }
    return -1;
}

const subSinkerMixedLanguage = StreamLanguage.define({
    name: 'subsinker-mixed',
    startState: createBlockScannerState,
    copyState: (s) => ({ ...s }),
    languageData: {
        commentTokens: { line: '#', block: { open: '/*', close: '*/' } }
    },
    token(stream, state) {
        if (stream.sol()) {
            resetLineFlags(state);
        }

        if (state.inBlockComment) {
            return consumeBlockComment(stream, state);
        }

        if (stream.eatSpace()) {
            return null;
        }

        const pos = stream.pos;
        const prevCh = pos > 0 ? stream.string[pos - 1] : '';
        const rest = stream.string.slice(pos);

        // Multi-line /* ... */ comment opener
        if (rest.startsWith('/*')) {
            const canStartBlock = !state.hasActiveCode
                || (state.isUriLine ? (prevCh === ' ' || prevCh === '\t') : true);
            if (canStartBlock) {
                stream.match('/*');
                state.inBlockComment = true;
                return consumeBlockComment(stream, state);
            }
        }

        // Single-line // comment
        if (rest.startsWith('//')) {
            const canStartSlash = !state.hasActiveCode
                || prevCh === ' '
                || prevCh === '\t'
                || (!state.isUriLine && ',}]"\''.includes(prevCh));
            if (canStartSlash) {
                stream.skipToEnd();
                return 'comment';
            }
        }

        // INI ; comment at start of active line
        if (rest[0] === ';' && !state.hasActiveCode) {
            stream.skipToEnd();
            return 'comment';
        }

        // Hash # comment vs URI #fragment node remark
        if (rest[0] === '#') {
            let canStartHashComment = false;
            if (!state.hasActiveCode) {
                canStartHashComment = true;
            } else if (state.isExactRuleLine) {
                canStartHashComment = false;
            } else if (state.isUriLine) {
                canStartHashComment = state.isHttpUriLine && (prevCh === ' ' || prevCh === '\t');
            } else if (state.isSurgeLine && !state.seenEqualsOnLine) {
                canStartHashComment = false;
            } else {
                canStartHashComment = prevCh === ' ' || prevCh === '\t' || ',}]'.includes(prevCh);
            }

            if (canStartHashComment) {
                stream.skipToEnd();
                return 'comment';
            }

            if (state.isUriLine && !state.isHttpUriLine) {
                const boundary = findInlineCommentBoundaryOnFragment(rest);
                if (boundary > 0) {
                    stream.pos += boundary;
                } else {
                    stream.skipToEnd();
                }
                return 'labelName';
            }
        }

        // Classify first active token on the line
        if (!state.hasActiveCode) {
            state.hasActiveCode = true;
            const uriMatch = rest.match(URI_SCHEME_RE);
            if (uriMatch) {
                state.isUriLine = true;
                const schemeLower = uriMatch[1].toLowerCase();
                state.isHttpUriLine = schemeLower === 'http' || schemeLower === 'https';
                stream.pos += uriMatch[0].length;
                return state.isHttpUriLine ? 'url' : 'keyword';
            }
            if (rest.toLowerCase().startsWith('exact:')) {
                state.isExactRuleLine = true;
                stream.pos += 6;
                return 'keyword';
            }
            if (SURGE_LINE_RE.test(rest)) {
                state.isSurgeLine = true;
                const eqIdx = rest.indexOf('=');
                if (eqIdx > 0) {
                    stream.pos += eqIdx;
                    return 'labelName';
                }
            }
            if (/^\[[^\]\r\n]+\]\s*$/.test(rest)) {
                stream.skipToEnd();
                return 'heading';
            }
            const trimmedRest = rest.trim();
            if (BASE64_BLOCK_RE.test(trimmedRest) && !trimmedRest.includes(':')) {
                stream.pos += trimmedRest.length;
                return 'atom';
            }
        }

        // Inside a URI line: consume until #fragment or whitespace-preceded // or /*
        if (state.isUriLine) {
            if (state.isHttpUriLine) {
                let step = 0;
                while (pos + step < stream.string.length) {
                    const c = stream.string[pos + step];
                    const p = step > 0 ? stream.string[pos + step - 1] : prevCh;
                    const two = stream.string.slice(pos + step, pos + step + 2);
                    if ((p === ' ' || p === '\t') && (two === '//' || two === '/*' || c === '#')) {
                        break;
                    }
                    step++;
                }
                stream.pos += Math.max(1, step);
                return 'url';
            }

            let step = 0;
            while (pos + step < stream.string.length) {
                const c = stream.string[pos + step];
                const p = step > 0 ? stream.string[pos + step - 1] : prevCh;
                const two = stream.string.slice(pos + step, pos + step + 2);
                if (c === '#' && step > 0) break;
                if ((p === ' ' || p === '\t') && (two === '//' || two === '/*')) break;
                step++;
            }
            stream.pos += Math.max(1, step);
            return 'string';
        }

        // Surge assignment `=` and protocol type
        if (state.isSurgeLine && !state.seenEqualsOnLine && rest[0] === '=') {
            state.seenEqualsOnLine = true;
            stream.next();
            return 'operator';
        }

        // Quoted strings (JSON / YAML)
        if (rest[0] === '"' || rest[0] === "'") {
            const quote = rest[0];
            stream.next();
            while (!stream.eol()) {
                const ch = stream.next();
                if (ch === '\\') {
                    stream.next();
                    continue;
                }
                if (ch === quote) break;
            }
            const after = stream.string.slice(stream.pos);
            if (/^\s*:/.test(after)) {
                return 'propertyName';
            }
            return 'string';
        }

        // Unquoted YAML key (e.g. `proxies:`, `- name:`, `server:`)
        const yamlKeyMatch = rest.match(/^([A-Za-z_][A-Za-z0-9_.-]*)(\s*:)/);
        if (yamlKeyMatch && (pos === 0 || /[\s{,-]/.test(prevCh))) {
            stream.pos += yamlKeyMatch[1].length;
            return 'propertyName';
        }

        // Numbers & booleans
        const primMatch = rest.match(/^(?:true|false|null|-?\d+(?:\.\d+)?)(?=$|[\s,}\]:])/i);
        if (primMatch && (!prevCh || /[\s:\[{,=-]/.test(prevCh))) {
            stream.pos += primMatch[0].length;
            return /^(?:true|false|null)$/i.test(primMatch[0]) ? 'bool' : 'number';
        }

        if ('{}[],:-='.includes(rest[0])) {
            stream.next();
            return 'punctuation';
        }

        stream.next();
        return null;
    }
});

const subSinkerExcludeLanguage = StreamLanguage.define({
    name: 'subsinker-exclude',
    startState: () => ({ inBlockComment: false, hasActiveCode: false, isExactLine: false }),
    copyState: (s) => ({ ...s }),
    languageData: {
        commentTokens: { line: '#', block: { open: '/*', close: '*/' } }
    },
    token(stream, state) {
        if (stream.sol()) {
            state.hasActiveCode = false;
            state.isExactLine = false;
        }
        if (state.inBlockComment) {
            return consumeBlockComment(stream, state);
        }
        if (stream.eatSpace()) return null;

        const pos = stream.pos;
        const prevCh = pos > 0 ? stream.string[pos - 1] : '';
        const rest = stream.string.slice(pos);

        if (rest.startsWith('/*') && (!state.hasActiveCode || prevCh === ' ' || prevCh === '\t')) {
            stream.match('/*');
            state.inBlockComment = true;
            return consumeBlockComment(stream, state);
        }
        if (rest.startsWith('//') && (!state.hasActiveCode || prevCh === ' ' || prevCh === '\t')) {
            stream.skipToEnd();
            return 'comment';
        }
        if (rest[0] === ';' && !state.hasActiveCode) {
            stream.skipToEnd();
            return 'comment';
        }
        if (rest[0] === '#' && (!state.hasActiveCode || (!state.isExactLine && (prevCh === ' ' || prevCh === '\t')))) {
            stream.skipToEnd();
            return 'comment';
        }

        if (!state.hasActiveCode) {
            state.hasActiveCode = true;
            if (rest.toLowerCase().startsWith('exact:')) {
                state.isExactLine = true;
                stream.pos += 6;
                return 'deleted';
            }
        }

        if (state.isExactLine) {
            const boundary = findInlineCommentBoundaryOnFragment(rest);
            if (boundary > 0) {
                stream.pos += boundary;
            } else {
                stream.skipToEnd();
            }
            return 'labelName';
        }

        if ('|()[]^$*+?\\'.includes(rest[0])) {
            stream.next();
            return 'regexp';
        }

        stream.next();
        return 'string';
    }
});

const subSinkerJsoncLanguage = StreamLanguage.define({
    name: 'subsinker-jsonc',
    startState: () => ({ inBlockComment: false }),
    copyState: (s) => ({ ...s }),
    languageData: {
        commentTokens: { line: '//', block: { open: '/*', close: '*/' } },
        closeBrackets: { brackets: ['[', '{', '"'] }
    },
    token(stream, state) {
        if (state.inBlockComment) {
            return consumeBlockComment(stream, state);
        }
        if (stream.eatSpace()) return null;

        const pos = stream.pos;
        const prevCh = pos > 0 ? stream.string[pos - 1] : '';
        const rest = stream.string.slice(pos);

        if (rest.startsWith('/*')) {
            stream.match('/*');
            state.inBlockComment = true;
            return consumeBlockComment(stream, state);
        }
        if (rest.startsWith('//') || (rest[0] === '#' && (pos === 0 || /[\s,}\]]/.test(prevCh)))) {
            stream.skipToEnd();
            return 'comment';
        }
        if (rest[0] === '"') {
            stream.next();
            while (!stream.eol()) {
                const ch = stream.next();
                if (ch === '\\') {
                    stream.next();
                    continue;
                }
                if (ch === '"') break;
            }
            return /^\s*:/.test(stream.string.slice(stream.pos)) ? 'propertyName' : 'string';
        }
        const numMatch = rest.match(/^-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/);
        if (numMatch) {
            stream.pos += numMatch[0].length;
            return 'number';
        }
        const kwMatch = rest.match(/^(?:true|false|null)\b/);
        if (kwMatch) {
            stream.pos += kwMatch[0].length;
            return 'bool';
        }
        if ('{}[],:'.includes(rest[0])) {
            stream.next();
            return 'punctuation';
        }
        stream.next();
        return null;
    }
});

const subSinkerSurgeOrYamlLanguage = StreamLanguage.define({
    name: 'subsinker-surge-yaml',
    startState: () => ({ inBlockComment: false, hasActiveCode: false }),
    copyState: (s) => ({ ...s }),
    languageData: {
        commentTokens: { line: '#', block: { open: '/*', close: '*/' } }
    },
    token(stream, state) {
        if (stream.sol()) state.hasActiveCode = false;
        if (state.inBlockComment) return consumeBlockComment(stream, state);
        if (stream.eatSpace()) return null;

        const pos = stream.pos;
        const prevCh = pos > 0 ? stream.string[pos - 1] : '';
        const rest = stream.string.slice(pos);

        if (rest.startsWith('/*')) {
            stream.match('/*');
            state.inBlockComment = true;
            return consumeBlockComment(stream, state);
        }
        if (rest.startsWith('//') && (!state.hasActiveCode || prevCh === ' ' || prevCh === '\t' || ',}]"\''.includes(prevCh))) {
            stream.skipToEnd();
            return 'comment';
        }
        if ((rest[0] === '#' || rest[0] === ';') && (!state.hasActiveCode || prevCh === ' ' || prevCh === '\t')) {
            stream.skipToEnd();
            return 'comment';
        }

        if (!state.hasActiveCode && /^\[[^\]\r\n]+\]\s*$/.test(rest)) {
            state.hasActiveCode = true;
            stream.skipToEnd();
            return 'heading';
        }
        state.hasActiveCode = true;

        if (rest[0] === '"' || rest[0] === "'") {
            const q = rest[0];
            stream.next();
            while (!stream.eol()) {
                const c = stream.next();
                if (c === '\\') { stream.next(); continue; }
                if (c === q) break;
            }
            return /^\s*:/.test(stream.string.slice(stream.pos)) ? 'propertyName' : 'string';
        }

        const keyMatch = rest.match(/^([A-Za-z_][A-Za-z0-9_.-]*)(\s*[:=])/);
        if (keyMatch && (pos === 0 || /[\s{,-]/.test(prevCh))) {
            stream.pos += keyMatch[1].length;
            return 'propertyName';
        }

        const primMatch = rest.match(/^(?:true|false|null|-?\d+(?:\.\d+)?)(?=$|[\s,}\]:])/i);
        if (primMatch && (!prevCh || /[\s:\[{,=-]/.test(prevCh))) {
            stream.pos += primMatch[0].length;
            return /^(?:true|false|null)$/i.test(primMatch[0]) ? 'bool' : 'number';
        }

        if ('{}[],:=-'.includes(rest[0])) {
            stream.next();
            return 'punctuation';
        }

        stream.next();
        return null;
    }
});

// Code folding for multi-line /* ... */ archives, JSON/YAML { ... } / [ ... ] blocks, and INI [Section] blocks
const subSinkerFoldExtension = foldService.of((state, lineStart, lineEnd) => {
    const line = state.doc.lineAt(lineStart);
    const text = line.text;
    const trimmed = text.trim();

    // 1. Multi-line /* ... */ block comments
    const openCommentIdx = text.indexOf('/*');
    if (openCommentIdx !== -1 && text.indexOf('*/', openCommentIdx + 2) === -1) {
        for (let ln = line.number + 1; ln <= Math.min(state.doc.lines, line.number + 2000); ln++) {
            const candidate = state.doc.line(ln);
            const closeIdx = candidate.text.indexOf('*/');
            if (closeIdx !== -1) {
                return { from: lineStart + openCommentIdx + 2, to: candidate.from + closeIdx };
            }
        }
    }

    // 2. Brace / Bracket blocks { ... } or [ ... ]
    const lastChar = trimmed.replace(/\/\/.*$|#.*$/, '').trim().slice(-1);
    if (lastChar === '{' || lastChar === '[') {
        const openCh = lastChar;
        const closeCh = openCh === '{' ? '}' : ']';
        const openCol = text.lastIndexOf(openCh);
        let depth = 1;
        for (let ln = line.number + 1; ln <= Math.min(state.doc.lines, line.number + 4000); ln++) {
            const candidate = state.doc.line(ln);
            for (let i = 0; i < candidate.text.length; i++) {
                const c = candidate.text[i];
                if (c === openCh) depth++;
                else if (c === closeCh) {
                    depth--;
                    if (depth === 0) {
                        return { from: lineStart + openCol + 1, to: candidate.from + i };
                    }
                }
            }
        }
    }

    // 3. Indented YAML blocks (e.g., `proxies:`)
    if (/^\s*[A-Za-z0-9_.-]+\s*:\s*(?:#.*|\/\/.*)?$/.test(text)) {
        const baseIndent = text.match(/^\s*/)[0].length;
        let lastFoldLine = null;
        for (let ln = line.number + 1; ln <= Math.min(state.doc.lines, line.number + 3000); ln++) {
            const candidate = state.doc.line(ln);
            if (!candidate.text.trim()) continue;
            const indent = candidate.text.match(/^\s*/)[0].length;
            if (indent > baseIndent) {
                lastFoldLine = candidate;
            } else {
                break;
            }
        }
        if (lastFoldLine && lastFoldLine.number > line.number) {
            return { from: lineEnd, to: lastFoldLine.to };
        }
    }

    return null;
});

const lightHighlightStyle = HighlightStyle.define([
    { tag: tags.comment, color: '#94a3b8', fontStyle: 'italic' },
    { tag: tags.url, color: '#0284c7', fontWeight: '600' },
    { tag: tags.keyword, color: '#059669', fontWeight: '600' },
    { tag: tags.deleted, color: '#e11d48', fontWeight: '600' },
    { tag: tags.labelName, color: '#d97706', fontWeight: '500' },
    { tag: tags.propertyName, color: '#7c3aed', fontWeight: '500' },
    { tag: tags.string, color: '#047857' },
    { tag: [tags.number, tags.bool], color: '#d97706' },
    { tag: tags.atom, color: '#0e7490' },
    { tag: tags.heading, color: '#4f46e5', fontWeight: '600' },
    { tag: tags.regexp, color: '#7c3aed', fontWeight: '600' },
    { tag: [tags.punctuation, tags.operator], color: '#64748b' }
]);

const darkHighlightStyle = HighlightStyle.define([
    { tag: tags.comment, color: '#64748b', fontStyle: 'italic' },
    { tag: tags.url, color: '#38bdf8', fontWeight: '600' },
    { tag: tags.keyword, color: '#34d399', fontWeight: '600' },
    { tag: tags.deleted, color: '#fb7185', fontWeight: '600' },
    { tag: tags.labelName, color: '#fbbf24', fontWeight: '500' },
    { tag: tags.propertyName, color: '#a78bfa', fontWeight: '500' },
    { tag: tags.string, color: '#6ee7b7' },
    { tag: [tags.number, tags.bool], color: '#fbbf24' },
    { tag: tags.atom, color: '#22d3ee' },
    { tag: tags.heading, color: '#818cf8', fontWeight: '600' },
    { tag: tags.regexp, color: '#c084fc', fontWeight: '600' },
    { tag: [tags.punctuation, tags.operator], color: '#94a3b8' }
]);

function buildThemeExtension(isDark) {
    const theme = EditorView.theme({
        '&': {
            height: '100%',
            maxHeight: '100%',
            fontSize: '13px',
            backgroundColor: 'transparent',
            color: isDark ? '#e2e8f0' : '#0f172a'
        },
        '.cm-scroller': {
            minHeight: '0',
            overflow: 'auto',
            fontFamily: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, 'Liberation Mono', monospace",
            lineHeight: '1.62'
        },
        '.cm-content': {
            padding: '10px 0',
            caretColor: isDark ? '#38bdf8' : '#0c8ee6'
        },
        '.cm-line': {
            padding: '0 12px'
        },
        '.cm-gutters': {
            backgroundColor: isDark ? 'rgba(15, 23, 42, 0.55)' : 'rgba(241, 245, 249, 0.7)',
            color: isDark ? '#475569' : '#94a3b8',
            border: 'none',
            borderRight: isDark ? '1px solid rgba(51, 65, 85, 0.55)' : '1px solid rgba(226, 232, 240, 0.85)',
            userSelect: 'none'
        },
        '.cm-lineNumbers .cm-gutterElement': {
            padding: '0 6px 0 10px',
            minWidth: '30px',
            fontSize: '11px'
        },
        '.cm-foldGutter .cm-gutterElement': {
            padding: '0 4px',
            cursor: 'pointer',
            color: isDark ? '#64748b' : '#94a3b8'
        },
        '.cm-activeLineGutter': {
            backgroundColor: isDark ? 'rgba(56, 189, 248, 0.08)' : 'rgba(12, 142, 230, 0.07)',
            color: isDark ? '#94a3b8' : '#475569'
        },
        '.cm-activeLine': {
            backgroundColor: isDark ? 'rgba(30, 41, 59, 0.38)' : 'rgba(241, 245, 249, 0.65)'
        },
        '&.cm-focused': {
            outline: 'none'
        },
        '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection': {
            backgroundColor: isDark ? 'rgba(12, 142, 230, 0.28) !important' : 'rgba(12, 142, 230, 0.18) !important'
        },
        '.cm-matchingBracket': {
            backgroundColor: isDark ? 'rgba(56, 189, 248, 0.22)' : 'rgba(12, 142, 230, 0.16)',
            outline: isDark ? '1px solid rgba(56, 189, 248, 0.45)' : '1px solid rgba(12, 142, 230, 0.35)',
            borderRadius: '2px'
        },
        '.cm-placeholder': {
            color: isDark ? '#64748b' : '#94a3b8',
            whiteSpace: 'pre-wrap'
        },
        '.cm-foldPlaceholder': {
            backgroundColor: isDark ? '#1e293b' : '#e2e8f0',
            color: isDark ? '#94a3b8' : '#475569',
            border: 'none',
            padding: '0 6px',
            margin: '0 4px',
            borderRadius: '4px',
            fontSize: '11px'
        },
        '.cm-panels': {
            backgroundColor: isDark ? '#0f172a' : '#f8fafc',
            color: isDark ? '#e2e8f0' : '#0f172a',
            borderBottom: isDark ? '1px solid #1e293b' : '1px solid #e2e8f0'
        },
        '.cm-searchMatch': {
            backgroundColor: isDark ? 'rgba(251, 191, 36, 0.25)' : 'rgba(251, 191, 36, 0.35)'
        },
        '.cm-searchMatch.cm-searchMatch-selected': {
            backgroundColor: isDark ? 'rgba(16, 185, 129, 0.38)' : 'rgba(16, 185, 129, 0.35)'
        },
        '.cm-subsinker-inline-actions': {
            display: 'inline-flex',
            alignItems: 'center',
            gap: '4px',
            marginLeft: '8px',
            verticalAlign: 'middle',
            userSelect: 'none'
        },
        '.cm-subsinker-probe-btn, .cm-subsinker-qr-btn': {
            display: 'inline-flex',
            alignItems: 'center',
            gap: '3.5px',
            padding: '1px 7px',
            height: '19px',
            borderRadius: '9999px',
            fontSize: '10.5px',
            lineHeight: '1',
            fontFamily: "system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
            fontWeight: '600',
            letterSpacing: '0.01em',
            verticalAlign: 'middle',
            userSelect: 'none',
            touchAction: 'manipulation',
            WebkitTapHighlightColor: 'transparent',
            cursor: 'pointer',
            whiteSpace: 'nowrap',
            transition: 'all 120ms ease'
        },
        '.cm-subsinker-probe-btn': {
            border: isDark ? '1px solid rgba(52, 211, 153, 0.35)' : '1px solid rgba(16, 185, 129, 0.38)',
            backgroundColor: isDark ? 'rgba(6, 78, 59, 0.45)' : 'rgba(236, 253, 245, 0.92)',
            color: isDark ? '#6ee7b7' : '#047857'
        },
        '.cm-subsinker-probe-btn:hover:not(:disabled)': {
            backgroundColor: isDark ? 'rgba(16, 185, 129, 0.3)' : '#d1fae5',
            borderColor: isDark ? 'rgba(52, 211, 153, 0.65)' : '#10b981',
            transform: 'translateY(-0.5px)'
        },
        '.cm-subsinker-qr-btn': {
            border: isDark ? '1px solid rgba(148, 163, 184, 0.3)' : '1px solid rgba(148, 163, 184, 0.42)',
            backgroundColor: isDark ? 'rgba(30, 41, 59, 0.65)' : 'rgba(248, 250, 252, 0.95)',
            color: isDark ? '#cbd5e1' : '#475569'
        },
        '.cm-subsinker-qr-btn:hover:not(:disabled)': {
            backgroundColor: isDark ? 'rgba(14, 165, 233, 0.22)' : '#e0f2fe',
            borderColor: isDark ? 'rgba(56, 189, 248, 0.55)' : '#38bdf8',
            color: isDark ? '#7dd3fc' : '#0369a1',
            transform: 'translateY(-0.5px)'
        },
        '.cm-subsinker-probe-btn:disabled, .cm-subsinker-qr-btn:disabled': {
            opacity: '0.5',
            cursor: 'not-allowed'
        },
        '.cm-subsinker-probe-btn.is-probing': {
            opacity: '1',
            borderColor: isDark ? 'rgba(56, 189, 248, 0.55)' : 'rgba(14, 165, 233, 0.5)',
            backgroundColor: isDark ? 'rgba(12, 74, 110, 0.55)' : '#e0f2fe',
            color: isDark ? '#7dd3fc' : '#0369a1'
        },
        '.cm-subsinker-probe-dot': {
            width: '5px',
            height: '5px',
            borderRadius: '9999px',
            backgroundColor: 'currentColor',
            display: 'inline-block',
            flexShrink: '0'
        },
        '.cm-subsinker-qr-icon': {
            width: '9px',
            height: '9px',
            display: 'inline-block',
            flexShrink: '0'
        }
    }, { dark: isDark });

    return [theme, syntaxHighlighting(isDark ? darkHighlightStyle : lightHighlightStyle)];
}

function resolveLanguageExtension(mode, configType = '') {
    if (mode === 'exclude') return subSinkerExcludeLanguage;
    if (mode === 'jsonc') return subSinkerJsoncLanguage;
    if (mode === 'yaml') return [subSinkerSurgeOrYamlLanguage, yamlLang().support];
    if (mode === 'config') {
        if (configType === 'singbox') return subSinkerJsoncLanguage;
        if (configType === 'clash') return subSinkerSurgeOrYamlLanguage;
        return subSinkerSurgeOrYamlLanguage;
    }
    return subSinkerMixedLanguage;
}

function resolveDefaultLinePrefix(mode, configType = '') {
    if (mode === 'jsonc' || (mode === 'config' && configType === 'singbox')) {
        return '// ';
    }
    return '# ';
}

function runTransactionLineComment(view, defaultPrefix = '# ') {
    const { state } = view;
    const text = state.doc.toString();
    if (!text) {
        view.dispatch({
            changes: { from: 0, to: 0, insert: defaultPrefix },
            selection: EditorSelection.cursor(defaultPrefix.length)
        });
        view.focus();
        return true;
    }

    const mainRange = state.selection.main;
    const startLine = state.doc.lineAt(mainRange.from);
    const effTo = (mainRange.to > mainRange.from && state.doc.sliceString(mainRange.to - 1, mainRange.to) === '\n')
        ? mainRange.to - 1
        : mainRange.to;
    const endLine = state.doc.lineAt(effTo);

    const block = state.doc.sliceString(startLine.from, endLine.to);
    const blockLines = block.split('\n');
    const nonEmpty = blockLines.filter(l => l.trim().length > 0);

    if (nonEmpty.length === 0) {
        view.dispatch({
            changes: { from: startLine.from, to: endLine.to, insert: defaultPrefix },
            selection: EditorSelection.cursor(startLine.from + defaultPrefix.length)
        });
        view.focus();
        return true;
    }

    const isSingleCommentLine = (line) => /^\s*(?:\/\/|#|;)/.test(line) && !/^\s*\/\*/.test(line);
    const allCommented = nonEmpty.every(isSingleCommentLine);

    let updatedLines;
    if (allCommented) {
        updatedLines = blockLines.map(line => line.trim() ? line.replace(/^(\s*)(?:\/\/\s?|#\s?|;\s?)/, '$1') : line);
    } else {
        const preferDoubleSlash = defaultPrefix.trim() === '//'
            || nonEmpty.some(l => /^\s*\/\//.test(l))
            || (/^\s*\/\//m.test(text) && !/^\s*#/m.test(text));
        const prefix = preferDoubleSlash ? '// ' : '# ';
        const minIndent = nonEmpty.reduce((min, line) => {
            const m = line.match(/^[ \t]*/);
            return Math.min(min, m ? m[0].length : 0);
        }, Infinity);
        const indentPos = Number.isFinite(minIndent) ? minIndent : 0;
        updatedLines = blockLines.map(line => line.trim() ? `${line.slice(0, indentPos)}${prefix}${line.slice(indentPos)}` : line);
    }

    const updatedBlock = updatedLines.join('\n');
    const collapsed = mainRange.empty && blockLines.length === 1;
    const delta = updatedBlock.length - block.length;
    const nextAnchor = collapsed ? Math.max(startLine.from, mainRange.from + delta) : startLine.from;
    const nextHead = collapsed ? nextAnchor : (startLine.from + updatedBlock.length);

    view.dispatch({
        changes: { from: startLine.from, to: endLine.to, insert: updatedBlock },
        selection: EditorSelection.range(nextAnchor, nextHead)
    });
    view.focus();
    return true;
}

function runTransactionBlockComment(view) {
    const { state } = view;
    const text = state.doc.toString();
    if (!text) {
        view.dispatch({
            changes: { from: 0, to: 0, insert: '/*\n\n*/' },
            selection: EditorSelection.cursor(3)
        });
        view.focus();
        return true;
    }

    const mainRange = state.selection.main;
    let startLine = state.doc.lineAt(mainRange.from);
    const effTo = (mainRange.to > mainRange.from && state.doc.sliceString(mainRange.to - 1, mainRange.to) === '\n')
        ? mainRange.to - 1
        : mainRange.to;
    let endLine = state.doc.lineAt(effTo);

    const selectedText = state.doc.sliceString(mainRange.from, mainRange.to);
    const isInlinePartial = !mainRange.empty
        && !selectedText.includes('\n')
        && (mainRange.from > startLine.from || mainRange.to < endLine.to);

    if (isInlinePartial) {
        const trimmed = selectedText.trim();
        const replacement = (trimmed.startsWith('/*') && trimmed.endsWith('*/') && trimmed.length >= 4)
            ? selectedText.replace(/^(\s*)\/\*\s?/, '$1').replace(/\s?\*\/(\s*)$/, '$1')
            : `/* ${selectedText} */`;
        view.dispatch({
            changes: { from: mainRange.from, to: mainRange.to, insert: replacement },
            selection: EditorSelection.range(mainRange.from, mainRange.from + replacement.length)
        });
        view.focus();
        return true;
    }

    if (startLine.number > 1 && endLine.number < state.doc.lines) {
        const prevLine = state.doc.line(startLine.number - 1);
        const nextLine = state.doc.line(endLine.number + 1);
        if (prevLine.text.trim() === '/*' && nextLine.text.trim() === '*/') {
            startLine = prevLine;
            endLine = nextLine;
        }
    }

    const block = state.doc.sliceString(startLine.from, endLine.to);
    const trimmedBlock = block.trim();
    let updatedBlock;

    if (trimmedBlock.startsWith('/*') && trimmedBlock.endsWith('*/') && trimmedBlock.length >= 4) {
        updatedBlock = block
            .replace(/^(\s*)\/\*[ \t]*\r?\n?/, '$1')
            .replace(/\r?\n?[ \t]*\*\/(\s*)$/, '$1');
        if (updatedBlock === block) {
            updatedBlock = block.replace(/\/\*\s?/, '').replace(/\s?\*\//, '');
        }
    } else {
        updatedBlock = `/*\n${block}\n*/`;
    }

    view.dispatch({
        changes: { from: startLine.from, to: endLine.to, insert: updatedBlock },
        selection: EditorSelection.range(startLine.from, startLine.from + updatedBlock.length)
    });
    view.focus();
    return true;
}

const registry = new Map();

const refreshSourceProbeEffect = StateEffect.define();

const SOURCE_DIRECTIVE_COMMENT_RE = /(?:^|[\s,;])@[A-Za-z][A-Za-z0-9_-]*/;
const YAML_BLOCK_HEAD_RE = /^(?:proxies\s*:|-\s+(?:name|type|server|tag)\s*:)/i;
const INI_PROXY_SECTION_RE = /^\s*\[(?:Proxy|server_local)\]\s*$/im;

function analyzeMixedLines(rawText) {
    if (!rawText || typeof rawText !== 'string') return [];
    const rawLines = rawText.split('\n');
    const out = [];
    let inBlockComment = false;

    for (let lineIdx = 0; lineIdx < rawLines.length; lineIdx++) {
        const rawFull = rawLines[lineIdx];
        const line = rawFull.endsWith('\r') ? rawFull.slice(0, -1) : rawFull;
        let codeBuf = '';
        let commentBuf = '';
        let inQuote = null;
        let hasActiveCode = false;
        let isUriLine = false;
        let isHttpUriLine = false;
        let isExactRuleLine = false;
        let isSurgeLine = false;
        let seenEqualsOnLine = false;

        let i = 0;
        while (i < line.length) {
            if (inBlockComment) {
                const closeIdx = line.indexOf('*/', i);
                if (closeIdx === -1) {
                    commentBuf += line.slice(i);
                    i = line.length;
                    break;
                }
                commentBuf += line.slice(i, closeIdx + 2);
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
                if (ch === inQuote) inQuote = null;
                i += 1;
                continue;
            }

            if (ch === '/' && next === '*') {
                const canStartBlock = !hasActiveCode || (isUriLine ? (prev === ' ' || prev === '\t') : true);
                if (canStartBlock) {
                    const closeIdx = line.indexOf('*/', i + 2);
                    if (closeIdx === -1) {
                        commentBuf += line.slice(i);
                        inBlockComment = true;
                        i = line.length;
                        break;
                    }
                    commentBuf += line.slice(i, closeIdx + 2);
                    i = closeIdx + 2;
                    continue;
                }
            }

            if (ch === '/' && next === '/') {
                const canStartSlash = !hasActiveCode
                    || prev === ' '
                    || prev === '\t'
                    || (!isUriLine && ',}]"\''.includes(prev));
                if (canStartSlash) {
                    commentBuf += line.slice(i);
                    break;
                }
            }

            if (ch === ';' && !hasActiveCode) {
                commentBuf += line.slice(i);
                break;
            }

            if (ch === '#') {
                let canStartHash = false;
                if (!hasActiveCode) canStartHash = true;
                else if (isExactRuleLine) canStartHash = false;
                else if (isUriLine) canStartHash = isHttpUriLine && (prev === ' ' || prev === '\t');
                else if (isSurgeLine && !seenEqualsOnLine) canStartHash = false;
                else canStartHash = prev === ' ' || prev === '\t' || ',}]'.includes(prev);

                if (canStartHash) {
                    commentBuf += line.slice(i);
                    break;
                }
            }

            if (!hasActiveCode && ch !== ' ' && ch !== '\t') {
                hasActiveCode = true;
                const rest = line.slice(i);
                const uriMatch = rest.match(URI_SCHEME_RE);
                if (uriMatch) {
                    isUriLine = true;
                    const s = uriMatch[1].toLowerCase();
                    isHttpUriLine = s === 'http' || s === 'https';
                } else if (rest.toLowerCase().startsWith('exact:')) {
                    isExactRuleLine = true;
                } else if (SURGE_LINE_RE.test(rest)) {
                    isSurgeLine = true;
                }
            }

            if (ch === '=') seenEqualsOnLine = true;

            if (!isUriLine && !isExactRuleLine && (ch === '"' || ch === "'")) {
                const isMidWordApostrophe = ch === "'" && prev && /[A-Za-z0-9_]/.test(prev);
                if (!isMidWordApostrophe) inQuote = ch;
            }

            codeBuf += ch;
            i += 1;
        }

        const code = codeBuf.replace(/[ \t]+$/, '');
        const trimmedCode = code.trim();
        const trimmedComment = commentBuf.trim();
        out.push({
            lineNumber: lineIdx + 1,
            rawCode: code,
            trimmedCode,
            hasCode: trimmedCode.length > 0,
            isBlank: trimmedCode.length === 0 && trimmedComment.length === 0,
            hasDirectiveComment: trimmedCode.length === 0 && SOURCE_DIRECTIVE_COMMENT_RE.test(trimmedComment)
        });
    }

    return out;
}

/**
 * Detect discrete subscription URLs, proxy share URIs, Surge/QuanX lines, inline objects,
 * Base64 blocks, YAML blocks, or full config documents inside the mixed `#input` editor.
 * Returns 1-based `{ index, kind, label, startLine, endLine, directiveStartLine }` items.
 */
function detectMixedSourceLines(docText) {
    const analyzed = analyzeMixedLines(docText);
    if (analyzed.length === 0) return [];

    const activeLines = analyzed.filter(l => l.hasCode);
    if (activeLines.length === 0) return [];

    const findDirectiveStart = (startLine) => {
        let dirStart = startLine;
        for (let ln = startLine - 1; ln >= 1; ln--) {
            const prev = analyzed[ln - 1];
            if (!prev || prev.isBlank || prev.hasCode) break;
            if (prev.hasDirectiveComment) {
                dirStart = ln;
            }
        }
        return dirStart;
    };

    const strippedJoined = analyzed.map(l => l.rawCode).join('\n');
    const firstActive = activeLines[0];
    const lastActive = activeLines[activeLines.length - 1];

    // Whole-document Sing-Box JSON config (`{ ... "outbounds": [...] ... }`)
    if (
        firstActive.trimmedCode.startsWith('{') &&
        lastActive.trimmedCode.endsWith('}') &&
        strippedJoined.includes('"outbounds"') &&
        activeLines.length > 1
    ) {
        return [{
            index: 1,
            kind: 'configDoc',
            label: 'JSON 配置',
            startLine: firstActive.lineNumber,
            endLine: lastActive.lineNumber,
            directiveStartLine: findDirectiveStart(firstActive.lineNumber)
        }];
    }

    // Whole-document Surge / Loon / Quantumult X INI config
    if (INI_PROXY_SECTION_RE.test(strippedJoined)) {
        return [{
            index: 1,
            kind: 'configDoc',
            label: 'INI 配置',
            startLine: firstActive.lineNumber,
            endLine: lastActive.lineNumber,
            directiveStartLine: findDirectiveStart(firstActive.lineNumber)
        }];
    }

    // Whole-document Clash YAML config (`proxies:` + `proxy-groups:` or `rules:`)
    if (
        /^\s*proxies\s*:/im.test(strippedJoined) &&
        /^\s*(?:proxy-groups|rules|proxy-providers)\s*:/im.test(strippedJoined)
    ) {
        return [{
            index: 1,
            kind: 'configDoc',
            label: 'YAML 配置',
            startLine: firstActive.lineNumber,
            endLine: lastActive.lineNumber,
            directiveStartLine: findDirectiveStart(firstActive.lineNumber)
        }];
    }

    const sources = [];
    let yamlStart = 0;
    let yamlEnd = 0;

    const pushSource = (kind, label, startLine, endLine) => {
        sources.push({
            index: sources.length + 1,
            kind,
            label,
            startLine,
            endLine,
            directiveStartLine: findDirectiveStart(startLine)
        });
    };

    const flushYaml = () => {
        if (!yamlStart) return;
        pushSource('yamlBlock', 'YAML 块', yamlStart, yamlEnd);
        yamlStart = 0;
        yamlEnd = 0;
    };

    for (const item of analyzed) {
        if (!item.hasCode) {
            if (item.hasDirectiveComment && yamlStart) {
                flushYaml();
            }
            continue;
        }

        const line = item.trimmedCode;
        const uriMatch = line.match(URI_SCHEME_RE);
        if (uriMatch) {
            flushYaml();
            const scheme = uriMatch[1].toLowerCase();
            const isRemote = scheme === 'http' || scheme === 'https';
            pushSource(
                isRemote ? 'remote' : 'uri',
                isRemote ? '订阅' : '节点',
                item.lineNumber,
                item.lineNumber
            );
            continue;
        }

        if (SURGE_LINE_RE.test(line)) {
            flushYaml();
            pushSource('surgeLine', '节点', item.lineNumber, item.lineNumber);
            continue;
        }

        if (!yamlStart && /^(?:-\s*)?\{.*\}\s*,?$/.test(line)) {
            pushSource('inlineObject', '节点', item.lineNumber, item.lineNumber);
            continue;
        }

        if (YAML_BLOCK_HEAD_RE.test(line)) {
            if (!yamlStart) yamlStart = item.lineNumber;
            yamlEnd = item.lineNumber;
            continue;
        }

        if (yamlStart && (/^\s+\S/.test(item.rawCode) || /^-\s+/.test(line))) {
            yamlEnd = item.lineNumber;
            continue;
        }

        flushYaml();
        if (BASE64_BLOCK_RE.test(line) && !line.includes(':')) {
            pushSource('base64', 'Base64', item.lineNumber, item.lineNumber);
        } else {
            pushSource('raw', '节点', item.lineNumber, item.lineNumber);
        }
    }

    flushYaml();
    return sources;
}

class SourceProbeButtonWidget extends WidgetType {
    constructor(source, totalSources, editorEntry) {
        super();
        this.source = source;
        this.totalSources = totalSources;
        this.editorEntry = editorEntry;
    }

    eq(other) {
        return (
            other instanceof SourceProbeButtonWidget &&
            this.source.index === other.source.index &&
            this.source.kind === other.source.kind &&
            this.source.startLine === other.source.startLine &&
            this.source.endLine === other.source.endLine &&
            this.source.directiveStartLine === other.source.directiveStartLine &&
            this.totalSources === other.totalSources &&
            Boolean(this.editorEntry?.locked) === Boolean(other.editorEntry?.locked) &&
            Number(this.editorEntry?.probingLine || 0) === Number(other.editorEntry?.probingLine || 0)
        );
    }

    toDOM() {
        const wrap = document.createElement('span');
        wrap.className = 'cm-subsinker-inline-actions';
        const isLocked = Boolean(this.editorEntry?.locked);
        const isProbingThis = isLocked && Number(this.editorEntry?.probingLine || 0) === this.source.startLine;

        const buildDetail = () => ({
            editorId: this.editorEntry?.id || 'input',
            index: this.source.index,
            kind: this.source.kind,
            label: this.source.label,
            startLine: this.source.startLine,
            endLine: this.source.endLine,
            directiveStartLine: this.source.directiveStartLine,
            totalSources: this.totalSources
        });

        const probeBtn = document.createElement('button');
        probeBtn.type = 'button';
        probeBtn.className = `cm-subsinker-probe-btn${isProbingThis ? ' is-probing' : ''}`;
        probeBtn.disabled = isLocked;
        probeBtn.setAttribute('data-probe-line', String(this.source.startLine));
        probeBtn.setAttribute('data-probe-kind', this.source.kind);
        probeBtn.title = this.source.kind === 'remote'
            ? `仅体检此条订阅源 (#${this.source.index} · L${this.source.startLine})`
            : `仅体检此项节点/配置 (#${this.source.index} · L${this.source.startLine})`;

        const dot = document.createElement('span');
        dot.className = 'cm-subsinker-probe-dot';
        const text = document.createElement('span');
        text.textContent = isProbingThis ? '体检中…' : '体检';
        probeBtn.appendChild(dot);
        probeBtn.appendChild(text);

        const qrBtn = document.createElement('button');
        qrBtn.type = 'button';
        qrBtn.className = 'cm-subsinker-qr-btn';
        qrBtn.disabled = isLocked;
        qrBtn.setAttribute('data-qr-line', String(this.source.startLine));
        qrBtn.setAttribute('data-qr-kind', this.source.kind);
        qrBtn.title = this.source.kind === 'remote'
            ? `生成此条订阅源扫码二维码 (#${this.source.index} · L${this.source.startLine})`
            : `生成此项节点离线扫码二维码 (#${this.source.index} · L${this.source.startLine})`;
        qrBtn.innerHTML = '<svg class="cm-subsinker-qr-icon" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.35"><rect x="1.2" y="1.2" width="3.6" height="3.6" rx="0.5"/><rect x="7.2" y="1.2" width="3.6" height="3.6" rx="0.5"/><rect x="1.2" y="7.2" width="3.6" height="3.6" rx="0.5"/><path d="M7.2 7.5h1.5v1.5H7.2zM9.3 9.3h1.5v1.5H9.3zM9.3 7.2h1.5" stroke-linecap="round"/></svg><span>二维码</span>';

        const swallowMouseDown = (e) => {
            e.preventDefault();
            e.stopPropagation();
        };
        const stopTouchFocusSteal = (e) => {
            e.stopPropagation();
        };
        probeBtn.addEventListener('mousedown', swallowMouseDown);
        qrBtn.addEventListener('mousedown', swallowMouseDown);
        probeBtn.addEventListener('touchstart', stopTouchFocusSteal, { passive: true });
        qrBtn.addEventListener('touchstart', stopTouchFocusSteal, { passive: true });
        probeBtn.addEventListener('pointerdown', (e) => {
            if (e.pointerType !== 'touch') e.preventDefault();
            e.stopPropagation();
        });
        qrBtn.addEventListener('pointerdown', (e) => {
            if (e.pointerType !== 'touch') e.preventDefault();
            e.stopPropagation();
        });

        probeBtn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            if (this.editorEntry?.locked) return;
            if (typeof window !== 'undefined' && typeof CustomEvent === 'function') {
                window.dispatchEvent(new CustomEvent('subsinker:probe-source', { detail: buildDetail() }));
            }
        });

        qrBtn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            if (this.editorEntry?.locked) return;
            if (typeof window !== 'undefined' && typeof CustomEvent === 'function') {
                window.dispatchEvent(new CustomEvent('subsinker:qr-source', { detail: buildDetail() }));
            }
        });

        wrap.appendChild(probeBtn);
        wrap.appendChild(qrBtn);
        return wrap;
    }

    ignoreEvent() {
        return true;
    }
}

function buildSourceProbeDecorations(state, editorEntry) {
    const docText = state.doc.toString();
    if (!docText || !docText.trim()) return Decoration.none;
    const sources = detectMixedSourceLines(docText);
    if (sources.length === 0) return Decoration.none;

    const widgets = [];
    for (const src of sources) {
        if (src.startLine < 1 || src.startLine > state.doc.lines) continue;
        const line = state.doc.line(src.startLine);
        widgets.push(
            Decoration.widget({
                widget: new SourceProbeButtonWidget(src, sources.length, editorEntry),
                side: 1
            }).range(line.to)
        );
    }

    return Decoration.set(widgets, true);
}

function createSourceProbeExtension(editorEntry) {
    return ViewPlugin.fromClass(
        class {
            constructor(view) {
                this.decorations = buildSourceProbeDecorations(view.state, editorEntry);
            }

            update(update) {
                const forceRefresh = update.transactions.some(tr =>
                    tr.effects.some(ef => ef.is(refreshSourceProbeEffect))
                );
                if (update.docChanged || forceRefresh) {
                    this.decorations = buildSourceProbeDecorations(update.state, editorEntry);
                }
            }
        },
        {
            decorations: (v) => v.decorations
        }
    );
}

function isDarkActive() {
    return typeof document !== 'undefined' && document.documentElement.classList.contains('dark');
}

function syncTextareaFromCm(textarea, nextValue, entry) {
    if (textarea.value === nextValue) return;
    entry.syncingFromCm = true;
    textarea.value = nextValue;
    textarea.dispatchEvent(new Event('input', { bubbles: true }));
    textarea.dispatchEvent(new Event('change', { bubbles: true }));
    entry.syncingFromCm = false;
}

function mountEditorContainer(container) {
    const targetId = container.getAttribute('data-cm-target');
    if (!targetId || registry.has(targetId)) return;

    const textarea = document.getElementById(targetId);
    if (!textarea) return;

    const mode = container.getAttribute('data-subsinker-cm') || 'mixed';
    const initialConfigType = container.getAttribute('data-cm-config-type') || 'singbox';
    const isReadonly = container.getAttribute('data-cm-readonly') === 'true' || textarea.hasAttribute('readonly');
    const enableSourceProbe = container.getAttribute('data-cm-source-probe') === 'true';
    const placeholderText = textarea.getAttribute('placeholder') || '';

    const langCompartment = new Compartment();
    const themeCompartment = new Compartment();
    const lockCompartment = new Compartment();

    const entry = {
        id: targetId,
        mode,
        configType: initialConfigType,
        isReadonly,
        enableSourceProbe,
        locked: false,
        probingLine: 0,
        container,
        textarea,
        langCompartment,
        themeCompartment,
        lockCompartment,
        view: null,
        syncingFromCm: false
    };

    const customCommentKeymap = keymap.of([
        {
            key: 'Mod-/',
            run: (view) => {
                if (entry.locked || entry.isReadonly) return true;
                return runTransactionLineComment(view, resolveDefaultLinePrefix(entry.mode, entry.configType));
            }
        },
        {
            key: 'Shift-Alt-a',
            run: (view) => {
                if (entry.locked || entry.isReadonly) return true;
                return runTransactionBlockComment(view);
            }
        },
        {
            key: 'Mod-Shift-/',
            run: (view) => {
                if (entry.locked || entry.isReadonly) return true;
                return runTransactionBlockComment(view);
            }
        }
    ]);

    const state = EditorState.create({
        doc: textarea.value || '',
        extensions: [
            lineNumbers(),
            highlightActiveLineGutter(),
            highlightSpecialChars(),
            history(),
            foldGutter({ openText: '▾', closedText: '▸' }),
            subSinkerFoldExtension,
            drawSelection(),
            dropCursor(),
            EditorState.allowMultipleSelections.of(true),
            indentOnInput(),
            bracketMatching(),
            rectangularSelection(),
            crosshairCursor(),
            highlightActiveLine(),
            highlightSelectionMatches(),
            EditorView.lineWrapping,
            isReadonly ? [EditorState.readOnly.of(true), EditorView.editable.of(false)] : [],
            lockCompartment.of([]),
            placeholderText ? cmPlaceholder(placeholderText) : [],
            isReadonly ? [] : customCommentKeymap,
            keymap.of([
                ...defaultKeymap,
                ...historyKeymap,
                ...foldKeymap,
                ...searchKeymap,
                ...(isReadonly ? [] : [indentWithTab])
            ]),
            langCompartment.of(resolveLanguageExtension(mode, initialConfigType)),
            themeCompartment.of(buildThemeExtension(isDarkActive())),
            enableSourceProbe ? createSourceProbeExtension(entry) : [],
            EditorView.updateListener.of((update) => {
                if (update.docChanged) {
                    syncTextareaFromCm(textarea, update.state.doc.toString(), entry);
                }
            })
        ]
    });

    const mountPoint = container.querySelector('[data-cm-mount]') || container;
    const view = new EditorView({
        state,
        parent: mountPoint
    });
    entry.view = view;

    // Hide fallback textarea visually while keeping it in DOM for Alpine x-model & form accessibility
    if (textarea.hasAttribute('required')) {
        textarea.dataset.cmRequired = 'true';
        textarea.removeAttribute('required');
    }
    textarea.classList.add('sr-only');
    textarea.setAttribute('tabindex', '-1');
    textarea.setAttribute('aria-hidden', 'true');
    mountPoint.classList.remove('hidden');

    registry.set(targetId, entry);

    // Sync any initial value Alpine populates right after mount
    const syncExternalValue = (addToHistory = false) => {
        if (entry.syncingFromCm) return;
        const currentDoc = entry.view.state.doc.toString();
        const domVal = textarea.value || '';
        if (domVal !== currentDoc) {
            entry.view.dispatch({
                changes: { from: 0, to: currentDoc.length, insert: domVal },
                annotations: addToHistory ? [] : [Transaction.addToHistory.of(false)]
            });
        }
    };

    // Observe external Alpine x-model updates via polling-free event + microtask check
    textarea.addEventListener('subsinker:sync', (e) => {
        syncExternalValue(Boolean(e?.detail?.addToHistory));
    });

    // Intercept programmatic `.value = ...` assignments initiated by Alpine's x-model
    const proto = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value');
    if (proto && proto.get && proto.set) {
        Object.defineProperty(textarea, 'value', {
            configurable: true,
            get() {
                return proto.get.call(this);
            },
            set(next) {
                proto.set.call(this, next);
                if (!entry.syncingFromCm) {
                    const normalized = String(next ?? '');
                    const currentDoc = entry.view.state.doc.toString();
                    if (normalized !== currentDoc) {
                        entry.view.dispatch({
                            changes: { from: 0, to: currentDoc.length, insert: normalized }
                        });
                    }
                }
            }
        });
    }

    // Re-measure when parent hidden container (drawer / tab) becomes visible
    if (typeof IntersectionObserver === 'function') {
        const io = new IntersectionObserver((entries) => {
            for (const item of entries) {
                if (item.isIntersecting) {
                    entry.view.requestMeasure();
                }
            }
        });
        io.observe(container);
    }
}

function mountAllEditors() {
    if (typeof document === 'undefined') return;
    const nodes = document.querySelectorAll('[data-subsinker-cm]');
    nodes.forEach(mountEditorContainer);
}

function refreshAllThemes() {
    const dark = isDarkActive();
    for (const entry of registry.values()) {
        entry.view.dispatch({
            effects: entry.themeCompartment.reconfigure(buildThemeExtension(dark))
        });
    }
}

const SubSinkerEditor = {
    mountAll: mountAllEditors,

    has(id) {
        return registry.has(id);
    },

    getView(id) {
        return registry.get(id)?.view || null;
    },

    isLocked(id) {
        return Boolean(registry.get(id)?.locked);
    },

    setLocked(id, locked, options = {}) {
        const entry = registry.get(id);
        if (!entry) return false;
        const nextLocked = Boolean(locked);
        const nextProbingLine = nextLocked ? (Number(options.probingLine) || 0) : 0;
        entry.locked = nextLocked;
        entry.probingLine = nextProbingLine;
        entry.container.setAttribute('data-cm-locked', nextLocked ? 'true' : 'false');
        if (nextLocked && entry.view?.contentDOM && typeof entry.view.contentDOM.blur === 'function') {
            entry.view.contentDOM.blur();
        }
        const effects = [
            entry.lockCompartment.reconfigure(
                nextLocked ? [EditorState.readOnly.of(true), EditorView.editable.of(false)] : []
            )
        ];
        if (entry.enableSourceProbe) {
            effects.push(refreshSourceProbeEffect.of(nextProbingLine));
        }
        entry.view.dispatch({ effects });
        return true;
    },

    detectSources(idOrText) {
        if (registry.has(idOrText)) {
            return detectMixedSourceLines(registry.get(idOrText).view.state.doc.toString());
        }
        return detectMixedSourceLines(typeof idOrText === 'string' ? idOrText : '');
    },

    setValue(id, nextText, options = {}) {
        const entry = registry.get(id);
        const normalized = String(nextText ?? '');
        if (!entry) return false;
        const current = entry.view.state.doc.toString();
        if (current === normalized) return true;
        const addToHistory = options.addToHistory !== false;
        entry.view.dispatch({
            changes: { from: 0, to: current.length, insert: normalized },
            annotations: addToHistory ? [] : [Transaction.addToHistory.of(false)]
        });
        if (options.focus && !entry.locked) {
            entry.view.focus();
        }
        return true;
    },

    toggleLineComment(id, explicitPrefix = '') {
        const entry = registry.get(id);
        if (!entry || entry.locked || entry.isReadonly) return false;
        const prefix = explicitPrefix || resolveDefaultLinePrefix(entry.mode, entry.configType);
        return runTransactionLineComment(entry.view, prefix);
    },

    toggleBlockComment(id) {
        const entry = registry.get(id);
        if (!entry || entry.locked || entry.isReadonly) return false;
        return runTransactionBlockComment(entry.view);
    },

    setConfigType(id, configType) {
        const entry = registry.get(id);
        if (!entry) return false;
        entry.configType = configType || 'singbox';
        entry.view.dispatch({
            effects: entry.langCompartment.reconfigure(resolveLanguageExtension(entry.mode, entry.configType))
        });
        return true;
    },

    setMode(id, nextMode, configType = '') {
        const entry = registry.get(id);
        if (!entry) return false;
        entry.mode = nextMode || 'mixed';
        if (configType) entry.configType = configType;
        entry.view.dispatch({
            effects: entry.langCompartment.reconfigure(resolveLanguageExtension(entry.mode, entry.configType))
        });
        return true;
    },

    refreshAllMeasures() {
        for (const entry of registry.values()) {
            entry.view.requestMeasure();
        }
    },

    jumpToLine(id, startLineNumber, endLineNumber = startLineNumber) {
        const entry = registry.get(id);
        if (!entry) return false;
        const { state } = entry.view;
        const safeStart = Math.max(1, Math.min(state.doc.lines, Number(startLineNumber) || 1));
        const safeEnd = Math.max(safeStart, Math.min(state.doc.lines, Number(endLineNumber) || safeStart));
        const fromPos = state.doc.line(safeStart).from;
        const toPos = state.doc.line(safeEnd).to;
        entry.view.dispatch({
            selection: EditorSelection.range(fromPos, toPos),
            effects: EditorView.scrollIntoView(fromPos, { y: 'center' })
        });
        if (!entry.locked) {
            entry.view.focus();
        }
        return true;
    }
};

export {
    subSinkerMixedLanguage,
    subSinkerExcludeLanguage,
    subSinkerJsoncLanguage,
    subSinkerSurgeOrYamlLanguage,
    subSinkerFoldExtension,
    detectMixedSourceLines,
    createSourceProbeExtension,
    SubSinkerEditor
};

if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    window.SubSinkerEditor = SubSinkerEditor;

    const boot = () => {
        mountAllEditors();

        // Watch `<html class="dark">` toggles and dynamically added editors
        const htmlObserver = new MutationObserver(() => refreshAllThemes());
        htmlObserver.observe(document.documentElement, {
            attributes: true,
            attributeFilter: ['class']
        });

        // Re-sync right after Alpine finishes x-inithydration
        setTimeout(() => {
            mountAllEditors();
            for (const entry of registry.values()) {
                const domVal = entry.textarea.value || '';
                const cmVal = entry.view.state.doc.toString();
                if (domVal !== cmVal) {
                    entry.view.dispatch({
                        changes: { from: 0, to: cmVal.length, insert: domVal },
                        annotations: [Transaction.addToHistory.of(false)]
                    });
                }
            }
        }, 0);
    };

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', boot);
    } else {
        boot();
    }
    document.addEventListener('alpine:initialized', mountAllEditors);
}
