export const formLogicFn = (t) => {
    window.formData = function () {
        // Keep all local helpers as arrow functions so toString() remains browser-safe without esbuild __name helpers
        const URI_SCHEME_PREFIX_RE = new RegExp('^([a-z][a-z0-9+.-]*):' + '//', 'i');
        const SURGE_ASSIGN_LOOKAHEAD_RE = /^(?:(?:shadowsocks|vmess|trojan|http|socks5)\s*=\s*[^=\r\n]+:|\s*[^=;{\[\r\n]+=\s*(?:ss|ssr|shadowsocks|shadowsocksr|vmess|trojan|tuic|hysteria2|hy2|socks5|socks5-tls|http|https|snell)\s*,)/i;

        const scanLinesWithComments = (rawText, options = {}) => {
            const mode = options.mode || 'mixed';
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

                    if (ch === ';' && !hasActiveCode) {
                        flushCode();
                        hasComments = true;
                        tokens.push({ type: 'comment', kind: 'line', text: line.slice(i) });
                        i = line.length;
                        break;
                    }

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
        };

        const stripCommentsPreservingLines = (rawText, options = {}) => {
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
        };

        const stripJsoncComments = (rawText) => {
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
                    if (ch === '"') inString = false;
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
                    while (look < withoutComments.length && /\s/.test(withoutComments[look])) look++;
                    if (look < withoutComments.length && (withoutComments[look] === '}' || withoutComments[look] === ']')) {
                        i += 1;
                        continue;
                    }
                }
                out += ch;
                i += 1;
            }
            return out;
        };

        const escHtml = (s) => String(s || '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;');

        const highlightStructuredSpan = (rawCode) => {
            if (!rawCode) return '';
            const sectionMatch = rawCode.match(/^(\s*)(\[[^\]\r\n]+\])(\s*)$/);
            if (sectionMatch) {
                const [, pre, sec, post] = sectionMatch;
                return `${escHtml(pre)}<span class="text-indigo-600 dark:text-indigo-400">${escHtml(sec)}</span>${escHtml(post)}`;
            }

            let prefixHtml = '';
            let rest = rawCode;
            const yamlKeyMatch = rest.match(/^(\s*(?:-\s+)?)([A-Za-z_][A-Za-z0-9_.-]*)(\s*:)(.*)$/);
            if (yamlKeyMatch) {
                const [, lead, keyName, colon, after] = yamlKeyMatch;
                prefixHtml = `${escHtml(lead)}<span class="text-violet-600 dark:text-violet-400">${escHtml(keyName)}</span><span class="text-slate-400 dark:text-slate-500">${escHtml(colon)}</span>`;
                rest = after;
            }

            let html = prefixHtml;
            let i = 0;
            while (i < rest.length) {
                const ch = rest[i];
                if (ch === '"' || ch === "'") {
                    const quote = ch;
                    let end = i + 1;
                    while (end < rest.length) {
                        if (rest[end] === '\\' && end + 1 < rest.length) {
                            end += 2;
                            continue;
                        }
                        if (rest[end] === quote) {
                            end += 1;
                            break;
                        }
                        end += 1;
                    }
                    const literal = rest.slice(i, end);
                    let look = end;
                    while (look < rest.length && (rest[look] === ' ' || rest[look] === '\t')) look++;
                    const isKey = look < rest.length && rest[look] === ':';
                    const cls = isKey
                        ? 'text-violet-600 dark:text-violet-400'
                        : 'text-emerald-700 dark:text-emerald-300';
                    html += `<span class="${cls}">${escHtml(literal)}</span>`;
                    i = end;
                    continue;
                }

                const primMatch = rest.slice(i).match(/^(?:true|false|null|-?\d+(?:\.\d+)?)(?=$|[\s,}\]:])/i);
                const prevCh = i > 0 ? rest[i - 1] : '';
                if (primMatch && (!prevCh || /[\s:\[{,=]/.test(prevCh))) {
                    html += `<span class="text-amber-600 dark:text-amber-400">${escHtml(primMatch[0])}</span>`;
                    i += primMatch[0].length;
                    continue;
                }

                if ('{}[],:'.includes(ch)) {
                    html += `<span class="text-slate-400 dark:text-slate-500">${escHtml(ch)}</span>`;
                    i += 1;
                    continue;
                }

                let plainEnd = i + 1;
                while (plainEnd < rest.length && !'"\'{}[],:'.includes(rest[plainEnd])) {
                    const sub = rest.slice(plainEnd);
                    if (/^(?:true|false|null|-?\d+(?:\.\d+)?)(?=$|[\s,}\]:])/i.test(sub) && /[\s:\[{,=]/.test(rest[plainEnd - 1])) {
                        break;
                    }
                    plainEnd += 1;
                }
                html += `<span class="text-slate-800 dark:text-slate-200">${escHtml(rest.slice(i, plainEnd))}</span>`;
                i = plainEnd;
            }
            return html;
        };

        const highlightMixedCodeSpan = (rawCode) => {
            const trimmed = rawCode.trim();
            if (!trimmed) return escHtml(rawCode);

            const schemeRe = new RegExp('^(\\s*)([a-z][a-z0-9+.-]*:' + '//)(.*)$', 'i');
            const schemeMatch = rawCode.match(schemeRe);
            if (schemeMatch) {
                const [, lead, scheme, rest] = schemeMatch;
                const s = scheme.toLowerCase();
                if (s === ('http:' + '//') || s === ('https:' + '//')) {
                    return `${escHtml(lead)}<span class="text-sky-600 dark:text-sky-400 font-semibold">${escHtml(scheme)}</span><span class="text-sky-700 dark:text-sky-300">${escHtml(rest)}</span>`;
                }
                const hashIdx = rest.indexOf('#');
                if (hashIdx >= 0) {
                    const body = rest.slice(0, hashIdx);
                    const frag = rest.slice(hashIdx);
                    return `${escHtml(lead)}<span class="text-emerald-600 dark:text-emerald-400 font-semibold">${escHtml(scheme)}</span><span class="text-slate-700 dark:text-slate-200">${escHtml(body)}</span><span class="text-amber-600 dark:text-amber-400">${escHtml(frag)}</span>`;
                }
                return `${escHtml(lead)}<span class="text-emerald-600 dark:text-emerald-400 font-semibold">${escHtml(scheme)}</span><span class="text-slate-700 dark:text-slate-200">${escHtml(rest)}</span>`;
            }

            const surgeMatch = rawCode.match(/^(\s*[^=;{\[\r\n]+)(=)(\s*(?:ss|shadowsocks|vmess|trojan|tuic|hysteria2|hy2|socks5|socks5-tls|http|https|snell)\s*,.*)$/i);
            if (surgeMatch) {
                const [, namePart, eq, restPart] = surgeMatch;
                return `${`<span class="text-amber-600 dark:text-amber-400">${escHtml(namePart)}</span>`}<span class="text-slate-400">${escHtml(eq)}</span><span class="text-indigo-600 dark:text-indigo-400">${escHtml(restPart)}</span>`;
            }

            if (/^[A-Za-z0-9+/_-]{20,}={0,2}$/.test(trimmed)) {
                return `<span class="text-cyan-700 dark:text-cyan-400">${escHtml(rawCode)}</span>`;
            }

            return highlightStructuredSpan(rawCode);
        };

        const highlightExcludeCodeSpan = (rawCode) => {
            const trimmed = rawCode.trim();
            if (!trimmed) return escHtml(rawCode);
            const exactMatch = rawCode.match(/^(\s*)(exact:)([\s\S]*)$/i);
            if (exactMatch) {
                const [, lead, prefix, target] = exactMatch;
                return `${escHtml(lead)}<span class="text-rose-600 dark:text-rose-400 font-semibold">${escHtml(prefix)}</span><span class="text-amber-700 dark:text-amber-300">${escHtml(target)}</span>`;
            }
            let out = '';
            for (let i = 0; i < rawCode.length; i++) {
                const ch = rawCode[i];
                if ('|()[]^$*+?\\'.includes(ch)) {
                    out += `<span class="text-violet-600 dark:text-violet-400 font-semibold">${escHtml(ch)}</span>`;
                } else {
                    out += `<span class="text-slate-800 dark:text-slate-200">${escHtml(ch)}</span>`;
                }
            }
            return out;
        };

        const renderHighlightedDocument = (rawInput, spanRenderer, scanOptions = {}) => {
            const text = rawInput || '';
            if (!text) return '';
            const { lines } = scanLinesWithComments(text, scanOptions);
            const renderedLines = lines.map(({ tokens }) => {
                if (!tokens.length) return '';
                return tokens.map((tok) => {
                    if (tok.type === 'comment') {
                        return `<span class="text-slate-400 dark:text-slate-500 italic">${escHtml(tok.text)}</span>`;
                    }
                    return spanRenderer(tok.text);
                }).join('');
            }).join('\n');
            return text.endsWith('\n') ? `${renderedLines}\n ` : renderedLines;
        };

        const parseSurgeValue = (rawValue = '') => {
            const trimmed = rawValue.trim();
            if (trimmed === '') return '';
            const unquoted = trimmed.replace(/^"(.*)"$/, '$1');
            const lower = unquoted.toLowerCase();
            if (lower === 'true') return true;
            if (lower === 'false') return false;
            if (/^-?\d+(\.\d+)?$/.test(unquoted)) return Number(unquoted);
            return unquoted;
        };

        const convertSurgeIniToJson = (content) => {
            const cleaned = stripCommentsPreservingLines(content || '');
            const lines = cleaned.split(/\r?\n/);
            const config = {};
            let currentSection = null;
            const ensureObject = (key) => {
                if (!config[key]) config[key] = {};
                return config[key];
            };
            const ensureArray = (key) => {
                if (!config[key]) config[key] = [];
                return config[key];
            };
            for (const rawLine of lines) {
                const line = rawLine.trim();
                if (!line || line.startsWith(';') || line.startsWith('#')) continue;
                const sectionMatch = line.match(/^\[(.+)]$/);
                if (sectionMatch) {
                    currentSection = sectionMatch[1].trim();
                    continue;
                }
                if (!currentSection) continue;
                const sectionName = currentSection.toLowerCase();
                if (sectionName === 'general' || sectionName === 'replica') {
                    const equalsIndex = line.indexOf('=');
                    if (equalsIndex === -1) continue;
                    const key = line.slice(0, equalsIndex).trim();
                    const value = line.slice(equalsIndex + 1).trim();
                    if (!key) continue;
                    const target = ensureObject(sectionName);
                    target[key] = parseSurgeValue(value);
                } else if (sectionName === 'proxy') {
                    ensureArray('proxies').push(line);
                } else if (sectionName === 'proxy group') {
                    ensureArray('proxy-groups').push(line);
                } else if (sectionName === 'rule') {
                    ensureArray('rules').push(line);
                } else {
                    ensureArray(sectionName).push(line);
                }
            }
            if (!config.general && !config.replica && !config.proxies && !config['proxy-groups']) {
                throw new Error('Unable to parse Surge INI content');
            }
            return config;
        };

        const parseSurgeConfigInput = (content) => {
            const trimmed = (content || '').trim();
            if (!trimmed) throw new Error('Config content is empty');
            try {
                return { configObject: JSON.parse(stripJsoncComments(trimmed)), convertedFromIni: false };
            } catch {
                const converted = convertSurgeIniToJson(content);
                return { configObject: converted, convertedFromIni: true };
            }
        };

        const buildOfflineQrSvg = (text) => {
            const utf8 = Array.from(new TextEncoder().encode(String(text || '')));
            const V_EC_L = [
                null,
                [26,7,1,19,0,0],[44,10,1,34,0,0],[70,15,1,55,0,0],[100,20,1,80,0,0],[134,26,1,108,0,0],
                [172,18,2,68,0,0],[196,20,2,78,0,0],[242,24,2,97,0,0],[292,30,2,116,0,0],[346,18,2,68,2,69],
                [404,20,4,81,0,0],[466,24,2,92,2,93],[532,26,4,107,0,0],[581,30,3,115,1,116],[655,22,5,87,1,88],
                [733,24,5,98,1,99],[815,28,1,107,5,108],[901,30,5,120,1,121],[991,28,3,113,4,114],[1085,28,3,107,5,108],
                [1156,28,4,116,4,117],[1258,28,2,111,7,112],[1364,30,4,121,5,122],[1474,30,6,117,4,118],[1588,26,8,106,4,107],
                [1706,28,10,114,2,115],[1828,30,8,122,4,123],[1921,30,3,117,10,118],[2051,30,7,116,7,117],[2185,30,5,115,10,116],
                [2323,30,13,115,3,116],[2465,30,17,115,0,0],[2611,30,17,115,1,116],[2761,30,13,115,6,116],[2876,30,12,121,7,122],
                [3034,30,6,121,14,122],[3196,30,17,122,4,123],[3362,30,4,122,18,123],[3532,30,20,117,4,118],[3706,30,19,118,6,119]
            ];
            let ver = 0;
            let spec = null;
            for (let v = 1; v <= 40; v++) {
                const sp = V_EC_L[v];
                const dataCap = sp[2] * sp[3] + sp[4] * sp[5];
                const lenBits = v <= 9 ? 8 : 16;
                if (4 + lenBits + utf8.length * 8 <= dataCap * 8) {
                    ver = v;
                    spec = sp;
                    break;
                }
            }
            if (!ver) return '';
            const totalDataCw = spec[2] * spec[3] + spec[4] * spec[5];
            const bits = [];
            const pushBits = (val, len) => {
                for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1);
            };
            pushBits(0x4, 4);
            pushBits(utf8.length, ver <= 9 ? 8 : 16);
            for (let i = 0; i < utf8.length; i++) pushBits(utf8[i], 8);
            pushBits(0, Math.min(4, totalDataCw * 8 - bits.length));
            while (bits.length % 8 !== 0) bits.push(0);
            const dataBytes = [];
            for (let i = 0; i < bits.length; i += 8) {
                let byteVal = 0;
                for (let j = 0; j < 8; j++) byteVal = (byteVal << 1) | bits[i + j];
                dataBytes.push(byteVal);
            }
            let padToggle = 0;
            while (dataBytes.length < totalDataCw) {
                dataBytes.push(padToggle ? 0x11 : 0xec);
                padToggle ^= 1;
            }
            const gfExp = new Array(512);
            const gfLog = new Array(256);
            let x = 1;
            for (let i = 0; i < 255; i++) {
                gfExp[i] = x;
                gfLog[x] = i;
                x <<= 1;
                if (x & 0x100) x ^= 0x11d;
            }
            for (let i = 255; i < 512; i++) gfExp[i] = gfExp[i - 255];
            const gfMul = (a, b) => (a === 0 || b === 0) ? 0 : gfExp[gfLog[a] + gfLog[b]];
            const rsGenPoly = (deg) => {
                let p = [1];
                for (let i = 0; i < deg; i++) {
                    const next = new Array(p.length + 1).fill(0);
                    const factor = gfExp[i];
                    for (let j = 0; j < p.length; j++) {
                        next[j] ^= p[j];
                        next[j + 1] ^= gfMul(p[j], factor);
                    }
                    p = next;
                }
                return p;
            };
            const rsEncode = (data, ecLen) => {
                const gen = rsGenPoly(ecLen);
                const rem = new Array(ecLen).fill(0);
                for (let i = 0; i < data.length; i++) {
                    const factor = data[i] ^ rem[0];
                    rem.shift();
                    rem.push(0);
                    for (let j = 0; j < ecLen; j++) rem[j] ^= gfMul(gen[j + 1], factor);
                }
                return rem;
            };
            const ecLen = spec[1];
            const dataBlocks = [];
            const ecBlocks = [];
            let offset = 0;
            for (let g = 0; g < 2; g++) {
                const count = g === 0 ? spec[2] : spec[4];
                const dLen = g === 0 ? spec[3] : spec[5];
                for (let b = 0; b < count; b++) {
                    const blk = dataBytes.slice(offset, offset + dLen);
                    offset += dLen;
                    dataBlocks.push(blk);
                    ecBlocks.push(rsEncode(blk, ecLen));
                }
            }
            const finalCw = [];
            const maxDLen = Math.max(spec[3], spec[5]);
            for (let i = 0; i < maxDLen; i++) {
                for (let b = 0; b < dataBlocks.length; b++) if (i < dataBlocks[b].length) finalCw.push(dataBlocks[b][i]);
            }
            for (let i = 0; i < ecLen; i++) {
                for (let b = 0; b < ecBlocks.length; b++) finalCw.push(ecBlocks[b][i]);
            }
            const size = ver * 4 + 17;
            const modules = [];
            const isFunc = [];
            for (let r = 0; r < size; r++) {
                modules.push(new Array(size).fill(false));
                isFunc.push(new Array(size).fill(false));
            }
            const setFunc = (r, c, dark) => {
                if (r >= 0 && r < size && c >= 0 && c < size) {
                    modules[r][c] = !!dark;
                    isFunc[r][c] = true;
                }
            };
            const drawFinder = (r, c) => {
                for (let dy = -1; dy <= 7; dy++) {
                    for (let dx = -1; dx <= 7; dx++) {
                        const dist = Math.max(Math.abs(dx - 3), Math.abs(dy - 3));
                        setFunc(r + dy, c + dx, dist !== 2 && dist !== 4);
                    }
                }
            };
            drawFinder(0, 0);
            drawFinder(0, size - 7);
            drawFinder(size - 7, 0);
            for (let i = 0; i < size; i++) {
                if (!isFunc[6][i]) setFunc(6, i, i % 2 === 0);
                if (!isFunc[i][6]) setFunc(i, 6, i % 2 === 0);
            }
            if (ver >= 2) {
                const numAlign = Math.floor(ver / 7) + 2;
                const step = ver === 32 ? 26 : Math.ceil((ver * 4 + 4) / (numAlign * 2 - 2)) * 2;
                const coords = [6];
                for (let pos = size - 7; coords.length < numAlign; pos -= step) coords.splice(1, 0, pos);
                for (let i = 0; i < coords.length; i++) {
                    for (let j = 0; j < coords.length; j++) {
                        if ((i === 0 && j === 0) || (i === 0 && j === coords.length - 1) || (i === coords.length - 1 && j === 0)) continue;
                        for (let dy = -2; dy <= 2; dy++) {
                            for (let dx = -2; dx <= 2; dx++) setFunc(coords[i] + dy, coords[j] + dx, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
                        }
                    }
                }
            }
            for (let i = 0; i <= 8; i++) {
                if (i !== 6) {
                    if (!isFunc[8][i]) setFunc(8, i, false);
                    if (!isFunc[i][8]) setFunc(i, 8, false);
                }
            }
            for (let i = 0; i < 8; i++) {
                setFunc(8, size - 1 - i, false);
                if (i < 7) setFunc(size - 1 - i, 8, false);
            }
            setFunc(size - 8, 8, true);
            if (ver >= 7) {
                let rem = ver;
                for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
                const vBits = (ver << 12) | rem;
                for (let i = 0; i < 18; i++) {
                    const bit = ((vBits >>> i) & 1) !== 0;
                    const a = size - 11 + (i % 3);
                    const b = Math.floor(i / 3);
                    setFunc(b, a, bit);
                    setFunc(a, b, bit);
                }
            }
            let bitIdx = 0;
            const totalBits = finalCw.length * 8;
            for (let right = size - 1; right >= 1; right -= 2) {
                if (right === 6) right = 5;
                for (let vert = 0; vert < size; vert++) {
                    for (let j = 0; j < 2; j++) {
                        const col = right - j;
                        const upward = ((right + 1) & 2) === 0;
                        const row = upward ? (size - 1 - vert) : vert;
                        if (!isFunc[row][col] && bitIdx < totalBits) {
                            modules[row][col] = ((finalCw[bitIdx >>> 3] >>> (7 - (bitIdx & 7))) & 1) !== 0;
                            bitIdx++;
                        }
                    }
                }
            }
            for (let r = 0; r < size; r++) {
                for (let c = 0; c < size; c++) {
                    if (!isFunc[r][c] && ((r + c) % 2 === 0)) modules[r][c] = !modules[r][c];
                }
            }
            const fmtData = 8;
            let fRem = fmtData;
            for (let i = 0; i < 10; i++) fRem = (fRem << 1) ^ ((fRem >>> 9) * 0x537);
            const fmtBits = ((fmtData << 10) | fRem) ^ 0x5412;
            for (let i = 0; i <= 5; i++) setFunc(8, i, ((fmtBits >>> i) & 1) !== 0);
            setFunc(8, 7, ((fmtBits >>> 6) & 1) !== 0);
            setFunc(8, 8, ((fmtBits >>> 7) & 1) !== 0);
            setFunc(7, 8, ((fmtBits >>> 8) & 1) !== 0);
            for (let i = 9; i < 15; i++) setFunc(14 - i, 8, ((fmtBits >>> i) & 1) !== 0);
            for (let i = 0; i < 8; i++) setFunc(8, size - 1 - i, ((fmtBits >>> i) & 1) !== 0);
            for (let i = 8; i < 15; i++) setFunc(size - 15 + i, 8, ((fmtBits >>> i) & 1) !== 0);
            setFunc(size - 8, 8, true);
            const margin = 2;
            const total = size + margin * 2;
            const paths = [];
            for (let r = 0; r < size; r++) {
                for (let c = 0; c < size; c++) {
                    if (modules[r][c]) paths.push(`M${c + margin},${r + margin}h1v1h-1z`);
                }
            }
            return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" class="w-full h-full" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="#ffffff"/><path d="${paths.join('')}" fill="#0f172a"/></svg>`;
        };

        const detectSourcesLocal = (rawInput) => {
            if (!rawInput || !rawInput.trim()) return [];
            const stripped = stripCommentsPreservingLines(rawInput);
            const text = stripped.trim();
            if (!text) return [];
            const counts = new Map();
            const bump = (label, count = 1) => counts.set(label, (counts.get(label) || 0) + count);

            const jsonCandidate = stripJsoncComments(rawInput).trim();
            if (jsonCandidate.startsWith('{') && jsonCandidate.includes('"outbounds"')) {
                bump('Sing-Box JSON');
                return Array.from(counts, ([label, count]) => ({ label, count }));
            }
            if (/^\s*\[Proxy\]/im.test(text)) {
                bump('Surge INI');
                return Array.from(counts, ([label, count]) => ({ label, count }));
            }

            const lines = stripped.split(/\r?\n/);
            let inYaml = false;
            for (const rawLine of lines) {
                const line = rawLine.trim();
                if (!line) continue;
                const schemeMatch = line.match(/^([a-z][a-z0-9+.-]*):\/\//i);
                if (schemeMatch) {
                    inYaml = false;
                    const s = schemeMatch[1].toLowerCase();
                    if (s === 'http' || s === 'https') bump('远程订阅');
                    else if (s === 'vless') bump('VLESS');
                    else if (s === 'vmess') bump('VMess');
                    else if (s === 'hy2' || s === 'hysteria2') bump('Hysteria2');
                    else if (s === 'hysteria') bump('Hysteria');
                    else if (s === 'trojan') bump('Trojan');
                    else if (s === 'ss') bump('SS');
                    else if (s === 'ssr') bump('SSR');
                    else if (s === 'tuic') bump('TUIC');
                    else if (s === 'anytls') bump('AnyTLS');
                    else if (s.startsWith('socks')) bump('SOCKS5');
                    else if (s.startsWith('http-') || s.startsWith('https-') || s === 'http+tls') bump('HTTP 代理');
                    else if (s === 'wireguard' || s === 'wg') bump('WireGuard');
                    else bump(s.toUpperCase());
                    continue;
                }
                if (/^[^=;{\[\r\n]+=\s*(ss|shadowsocks|vmess|trojan|tuic|hysteria2|hy2|socks5|socks5-tls|http|https|snell)\s*,/i.test(line)) {
                    inYaml = false;
                    bump('Surge 节点');
                    continue;
                }
                if (/^(-\s*)?\{.*\}\s*,?$/.test(line)) {
                    inYaml = false;
                    bump('YAML/JSON 节点');
                    continue;
                }
                if (/^proxies\s*:/i.test(line)) {
                    inYaml = true;
                    continue;
                }
                if (/^-\s+(name|type|server)\s*:/i.test(line)) {
                    inYaml = true;
                    bump('YAML 节点');
                    continue;
                }
                if (inYaml && /^\s+\S/.test(rawLine)) {
                    continue;
                }
                if (/^[A-Za-z0-9+/_-]{20,}={0,2}$/.test(line)) {
                    bump('Base64 订阅块');
                }
            }
            return Array.from(counts, ([label, count]) => ({ label, count }));
        };

        const LOCAL_SNAPSHOT_STORAGE_KEY = 'subsinkerOperationSnapshotsV1';
        const MAX_LOCAL_SNAPSHOTS = 30;
        const SNAPSHOT_GZIP_PREFIX = 'gz1:';
        const SNAPSHOT_RAW_PREFIX = 'raw1:';

        const bytesToB64Url = (bytes) => {
            let bin = '';
            const chunkSize = 0x8000;
            for (let i = 0; i < bytes.length; i += chunkSize) {
                bin += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
            }
            return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
        };

        const b64UrlToBytes = (str) => {
            const normalized = String(str || '').replace(/-/g, '+').replace(/_/g, '/');
            const pad = normalized.length % 4 ? '='.repeat(4 - (normalized.length % 4)) : '';
            const bin = atob(normalized + pad);
            const out = new Uint8Array(bin.length);
            for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
            return out;
        };

        const readAllStreamChunks = async (readable) => {
            const reader = readable.getReader();
            const chunks = [];
            let total = 0;
            while (true) {
                const { value, done } = await reader.read();
                if (done) break;
                if (value && value.byteLength) {
                    chunks.push(value);
                    total += value.byteLength;
                }
            }
            const merged = new Uint8Array(total);
            let offset = 0;
            for (const c of chunks) {
                merged.set(c, offset);
                offset += c.byteLength;
            }
            return merged;
        };

        const compressLocalPayload = async (obj) => {
            const serialized = typeof obj === 'string' ? obj : JSON.stringify(obj);
            const rawBytes = new TextEncoder().encode(serialized);
            if (typeof CompressionStream === 'function') {
                try {
                    const cs = new CompressionStream('gzip');
                    const writer = cs.writable.getWriter();
                    const writePromise = writer.write(rawBytes).then(() => writer.close());
                    const [gzBytes] = await Promise.all([readAllStreamChunks(cs.readable), writePromise]);
                    const gzEncoded = `${SNAPSHOT_GZIP_PREFIX}${bytesToB64Url(gzBytes)}`;
                    if (gzEncoded.length < serialized.length) {
                        const storedBytes = gzEncoded.length;
                        const savedRatio = rawBytes.byteLength > 0
                            ? Math.max(0, Number(((rawBytes.byteLength - storedBytes) / rawBytes.byteLength).toFixed(3)))
                            : 0;
                        return {
                            encoded: gzEncoded,
                            encoding: 'gzip',
                            rawBytes: rawBytes.byteLength,
                            storedBytes,
                            savedRatio
                        };
                    }
                } catch { }
            }
            return {
                encoded: `${SNAPSHOT_RAW_PREFIX}${serialized}`,
                encoding: 'raw',
                rawBytes: rawBytes.byteLength,
                storedBytes: rawBytes.byteLength,
                savedRatio: 0
            };
        };

        const decompressLocalPayload = async (encoded) => {
            if (typeof encoded !== 'string' || !encoded) throw new Error('快照内容为空');
            if (encoded.startsWith(SNAPSHOT_RAW_PREFIX)) {
                const body = encoded.slice(SNAPSHOT_RAW_PREFIX.length);
                try {
                    return JSON.parse(body);
                } catch {
                    const bytes = b64UrlToBytes(body);
                    return JSON.parse(new TextDecoder().decode(bytes));
                }
            }
            if (encoded.startsWith(SNAPSHOT_GZIP_PREFIX)) {
                if (typeof DecompressionStream !== 'function') {
                    throw new Error('当前浏览器不支持解压 gzip 快照');
                }
                const bytes = b64UrlToBytes(encoded.slice(SNAPSHOT_GZIP_PREFIX.length));
                const ds = new DecompressionStream('gzip');
                const writer = ds.writable.getWriter();
                const writePromise = writer.write(bytes).then(() => writer.close());
                const [raw] = await Promise.all([readAllStreamChunks(ds.readable), writePromise]);
                return JSON.parse(new TextDecoder().decode(raw));
            }
            return JSON.parse(encoded);
        };

        const quickFingerprint = (text) => {
            let h1 = 0x811c9dc5;
            let h2 = 0x9e3779b9;
            const str = String(text || '');
            for (let i = 0; i < str.length; i++) {
                const code = str.charCodeAt(i);
                h1 ^= code;
                h1 = Math.imul(h1, 0x01000193);
                h2 ^= code + i;
                h2 = Math.imul(h2, 0x85ebca6b);
            }
            return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
        };

        const formatDateKey = (ts) => {
            const d = new Date(Number(ts) || Date.now());
            const y = d.getFullYear();
            const m = String(d.getMonth() + 1).padStart(2, '0');
            const day = String(d.getDate()).padStart(2, '0');
            return `${y}-${m}-${day}`;
        };

        const formatTimeOnly = (ts) => {
            const d = new Date(Number(ts) || Date.now());
            const hh = String(d.getHours()).padStart(2, '0');
            const mm = String(d.getMinutes()).padStart(2, '0');
            const ss = String(d.getSeconds()).padStart(2, '0');
            return `${hh}:${mm}:${ss}`;
        };

        const formatDateTime = (ts) => `${formatDateKey(ts)} ${formatTimeOnly(ts)}`;

        const formatByteSize = (bytes) => {
            const n = Number(bytes) || 0;
            if (n < 1024) return `${n} B`;
            if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
            if (n < 1024 * 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB`;
            if (n < 1024 * 1024 * 1024 * 1024) return `${(n / (1024 * 1024 * 1024)).toFixed(2)} GB`;
            return `${(n / (1024 * 1024 * 1024 * 1024)).toFixed(2)} TB`;
        };

        const aggregateTrafficSummaryLocal = (sourcesList) => {
            const infos = (Array.isArray(sourcesList) ? sourcesList : []).map(s => s?.userinfo).filter(Boolean);
            if (!infos.length) return null;
            let totalUpload = 0;
            let totalDownload = 0;
            let totalQuota = 0;
            let quotaSourceCount = 0;
            let unlimitedSourceCount = 0;
            const expires = [];
            for (const info of infos) {
                totalUpload += Number(info.upload) || 0;
                totalDownload += Number(info.download) || 0;
                if ((Number(info.total) || 0) > 0) {
                    totalQuota += Number(info.total);
                    quotaSourceCount += 1;
                } else if (info.hasUnlimitedTotal) {
                    unlimitedSourceCount += 1;
                }
                if (info.expire && Number(info.expire) > 946684800) {
                    expires.push(Math.floor(Number(info.expire)));
                }
            }
            let chosenExpire = null;
            if (expires.length > 0) {
                const nowSec = Math.floor(Date.now() / 1000);
                const upcoming = expires.filter(ts => ts >= nowSec).sort((a, b) => a - b);
                chosenExpire = upcoming.length > 0 ? upcoming[0] : expires.sort((a, b) => a - b)[0];
            }
            const used = totalUpload + totalDownload;
            return {
                sourceCount: infos.length,
                quotaSourceCount,
                unlimitedSourceCount,
                upload: totalUpload,
                download: totalDownload,
                used,
                total: totalQuota,
                remaining: totalQuota > 0 ? Math.max(0, totalQuota - used) : null,
                usageRatio: totalQuota > 0 ? Math.min(1, Math.max(0, used / totalQuota)) : null,
                expire: chosenExpire
            };
        };

        const RECOGNIZED_SOURCE_DIRECTIVE_KEYS = new Set([
            'ua', 'user-agent', 'user_agent',
            'name', 'alias', 'tag',
            'prefix', 'suffix',
            'replace', 'rename', 'naming', 'template',
            'include', 'filter',
            'exclude', 'exclude-filter', 'exclude_filter',
            'dialer', 'dialer-proxy', 'dialer_proxy', 'relay', 'detour',
            'dialer-copy', 'dialer_copy', 'relay-copy', 'relay_copy',
            'redirect', 'follow-redirect', 'follow_redirect',
            'passthrough', 'mode',
            'expand-providers', 'expand_providers',
            'header', 'headers'
        ]);

        const createEmptySourcePolicyDraft = () => ({
            name: '',
            ua: '',
            prefix: '',
            suffix: '',
            replace: '',
            rename: '',
            include: '',
            exclude: '',
            dialer: '',
            dialerCopy: false,
            redirect: false,
            passthrough: false,
            expandProviders: false
        });

        const unquoteDirectiveVal = (rawVal) => {
            if (typeof rawVal !== 'string') return '';
            const trimmed = rawVal.trim();
            if (
                (trimmed.startsWith('"') && trimmed.endsWith('"') && trimmed.length >= 2) ||
                (trimmed.startsWith("'") && trimmed.endsWith("'") && trimmed.length >= 2)
            ) {
                return trimmed.slice(1, -1).replace(/\\(["'\\])/g, '$1');
            }
            return trimmed;
        };

        const formatDirectiveVal = (val) => {
            const str = String(val ?? '');
            if (/[\s"'#;,]/.test(str)) {
                return `"${str.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
            }
            return str;
        };

        const extractExistingHeadersTokenFromComment = (commentText) => {
            if (!commentText) return '';
            const re = /(?:^|[\s,;])@(?:headers?)=((?:"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|[^\s,;]+))/gi;
            let lastRaw = '';
            let match;
            while ((match = re.exec(commentText)) !== null) {
                if (match[1]) lastRaw = match[1];
            }
            return lastRaw;
        };

        const hasRecognizedDirectiveInComment = (commentText) => {
            if (!commentText || !commentText.includes('@')) return false;
            const body = commentText
                .replace(/^\s*(?:\/\*+|\/\/+|#+|;+)\s*/, '')
                .replace(/\s*\*+\/\s*$/, '');
            const re = /(?:^|[\s,;])@([A-Za-z][A-Za-z0-9_-]*)(?:=(?:"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|[^\s,;]+))?/g;
            let m;
            while ((m = re.exec(body)) !== null) {
                if (RECOGNIZED_SOURCE_DIRECTIVE_KEYS.has(String(m[1] || '').toLowerCase())) {
                    return true;
                }
            }
            return false;
        };

        const stripRecognizedDirectivesLocal = (commentText) => {
            if (!commentText) return '';
            const prefixMatch = commentText.match(/^(\s*(?:\/\/+|#+|;+))\s*/);
            const marker = prefixMatch ? prefixMatch[1].trim() : '#';
            let body = commentText
                .replace(/^\s*(?:\/\*+|\/\/+|#+|;+)\s*/, '')
                .replace(/\s*\*+\/\s*$/, '');
            body = body.replace(/(?:^|[\s,;])@([A-Za-z][A-Za-z0-9_-]*)(?:=(?:"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|[^\s,;]+))?/g, (full, rawKey) => {
                if (!RECOGNIZED_SOURCE_DIRECTIVE_KEYS.has(String(rawKey || '').toLowerCase())) {
                    return full;
                }
                return ' ';
            }).replace(/\s{2,}/g, ' ').trim();
            return body ? `${marker} ${body}` : '';
        };

        const BOOLEAN_FLAG_DIRECTIVE_KEYS = new Set([
            'redirect', 'follow-redirect', 'follow_redirect',
            'passthrough', 'provider',
            'expand-providers', 'expand_providers',
            'dialer-copy', 'dialer_copy', 'relay-copy', 'relay_copy'
        ]);

        const extractDirectiveTokensFromCommentsLocal = (commentTokens) => {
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
                    if (!RECOGNIZED_SOURCE_DIRECTIVE_KEYS.has(lower)) continue;
                    if (m[2] === undefined && !BOOLEAN_FLAG_DIRECTIVE_KEYS.has(lower)) continue;
                    found.push(m[2] !== undefined ? `@${key}=${m[2]}` : `@${key}`);
                }
            }
            return found;
        };

        const compactMixedInputWithLineMapLocal = (rawText) => {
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
                const dirTokens = extractDirectiveTokensFromCommentsLocal(commentTokens);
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
                        // Fall through to line-level compaction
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
        };

        const compactExcludeRulesLocal = (rawExclude) => {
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
        };

        const compactYamlTextLocal = (rawYaml) => {
            if (!rawYaml || typeof rawYaml !== 'string') return '';
            const stripped = stripCommentsPreservingLines(rawYaml, { mode: 'mixed' });
            const nonBlank = stripped
                .split(/\r?\n/)
                .map(line => line.replace(/[ \t]+$/, ''))
                .filter(line => line.trim().length > 0)
                .join('\n');
            if (!nonBlank) return '';
            if (typeof window !== 'undefined' && window.jsyaml?.load && window.jsyaml?.dump) {
                try {
                    const parsed = window.jsyaml.load(nonBlank);
                    if (parsed && typeof parsed === 'object') {
                        return window.jsyaml.dump(parsed, { noRefs: true, lineWidth: -1 }).trim();
                    }
                } catch {
                    // Keep stripped non-blank YAML when syntax is incomplete
                }
            }
            return nonBlank;
        };

        const compactBaseConfigForCompareLocal = (rawConfig, configType) => {
            if (!rawConfig || typeof rawConfig !== 'string') return '';
            const trimmed = rawConfig.trim();
            if (!trimmed) return '';
            if (configType === 'clash') {
                return compactYamlTextLocal(rawConfig);
            }
            if (configType === 'surge') {
                try {
                    const { configObject } = parseSurgeConfigInput(rawConfig);
                    return JSON.stringify(configObject);
                } catch {
                    return compactYamlTextLocal(rawConfig);
                }
            }
            try {
                const parsed = JSON.parse(stripJsoncComments(rawConfig));
                return JSON.stringify(parsed);
            } catch {
                return stripJsoncComments(rawConfig).replace(/\s+/g, '');
            }
        };

        const attachAndRemapPreviewLineNumbersLocal = (previewObj, lineMap) => {
            if (!previewObj || typeof previewObj !== 'object' || !Array.isArray(lineMap) || lineMap.length === 0) {
                return previewObj;
            }
            const mapStart = (ln) => {
                const n = Number(ln) || 0;
                return (n >= 1 && n <= lineMap.length) ? lineMap[n - 1].startLine : n;
            };
            const mapEnd = (ln, fallbackStart) => {
                const n = Number(ln) || 0;
                if (n >= 1 && n <= lineMap.length) return lineMap[n - 1].endLine;
                return n || fallbackStart;
            };
            const remapItem = (item) => {
                if (!item || typeof item !== 'object' || !item.startLine) return;
                if (!item._compactStartLine) {
                    item._compactStartLine = item.startLine;
                    item._compactEndLine = item.endLine || item.startLine;
                }
                const rawStart = mapStart(item._compactStartLine);
                const rawEnd = Math.max(rawStart, mapEnd(item._compactEndLine, rawStart));
                item.startLine = rawStart;
                item.endLine = rawEnd;
            };
            if (Array.isArray(previewObj.sources)) {
                for (const src of previewObj.sources) {
                    remapItem(src);
                    if (Array.isArray(src.nodes)) {
                        for (const nd of src.nodes) remapItem(nd);
                    }
                    if (Array.isArray(src.baseNodes)) {
                        for (const nd of src.baseNodes) remapItem(nd);
                    }
                }
            }
            if (Array.isArray(previewObj.nodes)) {
                for (const nd of previewObj.nodes) remapItem(nd);
            }
            return previewObj;
        };

        const parseLocalDirectivesForLine = (rawText, targetLine) => {
            const parsed = createEmptySourcePolicyDraft();
            if (!rawText || typeof rawText !== 'string') return parsed;
            const { lines } = scanLinesWithComments(rawText, { mode: 'mixed' });
            const idx = Math.max(0, Math.min(lines.length - 1, (Number(targetLine) || 1) - 1));
            if (!lines[idx]) return parsed;

            const commentTexts = [];
            const aboveComments = [];
            for (let p = idx - 1; p >= 0; p--) {
                const toks = lines[p]?.tokens || [];
                const hasCode = toks.some(t => t.type === 'code' && t.text.trim());
                const isBlank = toks.length === 0 || toks.every(t => !t.text.trim());
                if (isBlank || hasCode) break;
                const cTok = toks.find(t => t.type === 'comment');
                if (cTok) aboveComments.unshift(cTok.text);
            }
            commentTexts.push(...aboveComments);
            for (const tok of (lines[idx].tokens || [])) {
                if (tok.type === 'comment') commentTexts.push(tok.text);
            }

            const re = /(?:^|[\s,;])@([A-Za-z][A-Za-z0-9_-]*)(?:=((?:"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|[^\s,;]+)))?/g;
            for (const cText of commentTexts) {
                const body = cText.replace(/^\s*(?:\/\*+|\/\/+|#+|;+)\s*/, '').replace(/\s*\*+\/\s*$/, '');
                let m;
                re.lastIndex = 0;
                while ((m = re.exec(body)) !== null) {
                    const key = String(m[1] || '').toLowerCase();
                    const hasVal = m[2] !== undefined;
                    const val = hasVal ? unquoteDirectiveVal(m[2]) : '';
                    if (key === 'ua' || key === 'user-agent' || key === 'user_agent') parsed.ua = val.trim();
                    else if (key === 'name' || key === 'alias' || key === 'tag') parsed.name = val.trim();
                    else if (key === 'prefix') parsed.prefix = val;
                    else if (key === 'suffix') parsed.suffix = val;
                    else if (key === 'replace') parsed.replace = parsed.replace ? `${parsed.replace};;${val}` : val;
                    else if (key === 'rename' || key === 'naming' || key === 'template') parsed.rename = val;
                    else if (key === 'include' || key === 'filter') parsed.include = val.trim();
                    else if (key === 'exclude' || key === 'exclude-filter' || key === 'exclude_filter') parsed.exclude = val.trim();
                    else if (key === 'dialer' || key === 'dialer-proxy' || key === 'dialer_proxy' || key === 'relay' || key === 'detour') parsed.dialer = val.trim();
                    else if (key === 'dialer-copy' || key === 'dialer_copy' || key === 'relay-copy' || key === 'relay_copy') {
                        const norm = val.trim().toLowerCase();
                        parsed.dialerCopy = !hasVal || norm === 'true' || norm === '1' || norm === 'yes' || norm === 'copy';
                    }
                    else if (key === 'redirect' || key === 'follow-redirect' || key === 'follow_redirect') {
                        const norm = val.trim().toLowerCase();
                        parsed.redirect = !hasVal || norm === 'follow' || norm === 'true' || norm === '1' || norm === 'yes';
                    } else if (key === 'passthrough') {
                        const norm = val.trim().toLowerCase();
                        parsed.passthrough = !hasVal || norm === 'provider' || norm === 'direct' || norm === 'true' || norm === '1';
                    } else if (key === 'expand-providers' || key === 'expand_providers') {
                        const norm = val.trim().toLowerCase();
                        parsed.expandProviders = !hasVal || norm === 'true' || norm === '1' || norm === 'yes' || norm === 'on';
                    } else if (key === 'mode' && (val.trim().toLowerCase() === 'passthrough' || val.trim().toLowerCase() === 'provider')) {
                        parsed.passthrough = true;
                    }
                }
            }
            return parsed;
        };

        const upsertLineDirectivesLocal = (rawText, targetLine, draft, clearHeaders = false) => {
            if (typeof rawText !== 'string') return '';
            const rawLines = rawText.split('\n');
            const idx = Math.max(0, Math.min(rawLines.length - 1, (Number(targetLine) || 1) - 1));
            const { lines } = scanLinesWithComments(rawText, { mode: 'mixed' });

            let preservedHeadersRaw = '';
            const linesToDrop = new Set();
            for (let p = idx - 1; p >= 0; p--) {
                const toks = lines[p]?.tokens || [];
                const hasCode = toks.some(t => t.type === 'code' && t.text.trim());
                const isBlank = toks.length === 0 || toks.every(t => !t.text.trim());
                if (isBlank || hasCode) break;
                const cTok = toks.find(t => t.type === 'comment');
                if (cTok && hasRecognizedDirectiveInComment(cTok.text)) {
                    const hdr = extractExistingHeadersTokenFromComment(cTok.text);
                    if (hdr) preservedHeadersRaw = hdr;
                    const rest = stripRecognizedDirectivesLocal(cTok.text);
                    if (rest) {
                        rawLines[p] = lines[p].hasCr ? `${rest}\r` : rest;
                    } else {
                        linesToDrop.add(p);
                    }
                }
            }

            const targetMeta = lines[idx] || { tokens: [], hasCr: false };
            for (const tok of targetMeta.tokens) {
                if (tok.type === 'comment') {
                    const hdr = extractExistingHeadersTokenFromComment(tok.text);
                    if (hdr) preservedHeadersRaw = hdr;
                }
            }

            const codePart = targetMeta.tokens
                .filter(t => t.type === 'code')
                .map(t => t.text)
                .join('')
                .replace(/[ \t]+$/, '');

            const existingComments = targetMeta.tokens
                .filter(t => t.type === 'comment')
                .map(t => stripRecognizedDirectivesLocal(t.text))
                .filter(Boolean);

            const parts = [];
            if (draft?.name && draft.name.trim()) parts.push(`@name=${formatDirectiveVal(draft.name.trim())}`);
            if (draft?.ua && draft.ua.trim()) parts.push(`@ua=${formatDirectiveVal(draft.ua.trim())}`);
            if (draft?.replace && draft.replace.trim()) parts.push(`@replace=${formatDirectiveVal(draft.replace)}`);
            if (draft?.prefix) parts.push(`@prefix=${formatDirectiveVal(draft.prefix)}`);
            if (draft?.suffix) parts.push(`@suffix=${formatDirectiveVal(draft.suffix)}`);
            if (draft?.rename && draft.rename.trim()) parts.push(`@rename=${formatDirectiveVal(draft.rename.trim())}`);
            if (draft?.include && draft.include.trim()) parts.push(`@include=${formatDirectiveVal(draft.include.trim())}`);
            if (draft?.exclude && draft.exclude.trim()) parts.push(`@exclude=${formatDirectiveVal(draft.exclude.trim())}`);
            if (draft?.dialer && draft.dialer.trim()) {
                parts.push(`@dialer=${formatDirectiveVal(draft.dialer.trim())}`);
                if (draft?.dialerCopy) parts.push('@dialer-copy');
            }
            if (draft?.redirect) parts.push('@redirect=follow');
            if (draft?.passthrough) parts.push('@passthrough=provider');
            if (draft?.expandProviders) parts.push('@expand-providers');
            if (!clearHeaders && preservedHeadersRaw) parts.push(`@headers=${preservedHeadersRaw}`);

            const commentPieces = [];
            if (parts.length > 0) commentPieces.push(parts.join(' '));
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
        };

        const dumpClashItemYamlLocal = (clashObj) => {
            if (!clashObj || typeof clashObj !== 'object') return '';
            if (typeof window !== 'undefined' && window.jsyaml?.dump) {
                try {
                    return window.jsyaml.dump([clashObj], { lineWidth: -1, noRefs: true }).trim();
                } catch {
                    // Fall through to deterministic fallback serializer
                }
            }
            const fmtScalar = (v) => {
                if (v === null || v === undefined) return 'null';
                if (typeof v === 'number' || typeof v === 'boolean') return String(v);
                const s = String(v);
                if (!s || /[:#\[\]{}&*!|>'"%@`\s]/.test(s)) {
                    return JSON.stringify(s);
                }
                return s;
            };
            const entries = Object.entries(clashObj).filter(([, v]) => v !== undefined);
            if (!entries.length) return '';
            const linesOut = [];
            entries.forEach(([k, v], idx) => {
                const lead = idx === 0 ? '- ' : '  ';
                if (v && typeof v === 'object') {
                    linesOut.push(`${lead}${k}: ${JSON.stringify(v)}`);
                } else {
                    linesOut.push(`${lead}${k}: ${fmtScalar(v)}`);
                }
            });
            return linesOut.join('\n');
        };

        const renameShareUriFragmentLocal = (uri, nextName) => {
            if (!uri || typeof uri !== 'string') return '';
            if (uri.startsWith('vmess://')) {
                try {
                    const b64 = uri.slice(8).split('#')[0];
                    const jsonStr = decodeURIComponent(escape(atob(b64)));
                    const obj = JSON.parse(jsonStr);
                    obj.ps = nextName;
                    return `vmess://${btoa(unescape(encodeURIComponent(JSON.stringify(obj))))}`;
                } catch {
                    return uri;
                }
            }
            const hashPos = uri.indexOf('#');
            const base = hashPos >= 0 ? uri.slice(0, hashPos) : uri;
            return `${base}#${encodeURIComponent(nextName)}`;
        };

        const renameSurgeLineLocal = (surgeLine, nextName) => {
            if (!surgeLine || typeof surgeLine !== 'string') return '';
            const eqIdx = surgeLine.indexOf('=');
            if (eqIdx <= 0) return surgeLine;
            return `${nextName} ${surgeLine.slice(eqIdx)}`;
        };

        const formatNodeDetailFromPayloadLocal = (node, rawEditorInput = '') => {
            const payload = node?.nodePayload || {};
            const finalName = String(node?.name || payload.origName || '未命名节点').trim();
            const clashObj = payload.clashObj ? { ...payload.clashObj, name: finalName } : null;
            const singboxObj = payload.singboxObj ? { ...payload.singboxObj, tag: finalName } : null;
            const clashYaml = clashObj ? dumpClashItemYamlLocal(clashObj) : '';
            const singboxJson = singboxObj ? JSON.stringify(singboxObj, null, 2) : '';
            const shareUri = payload.shareUri ? renameShareUriFragmentLocal(payload.shareUri, finalName) : '';
            const surgeLine = payload.surgeLine ? renameSurgeLineLocal(payload.surgeLine, finalName) : '';

            let rawText = payload.rawLine || '';
            if (!rawText && payload.rawClash) {
                rawText = dumpClashItemYamlLocal(payload.rawClash);
            }
            if (!rawText && node?.sourceKind !== 'remote' && node?.startLine && rawEditorInput) {
                const rawLines = String(rawEditorInput).split(/\r?\n/);
                const start = Math.max(1, Number(node.startLine) || 1);
                const end = Math.min(rawLines.length, Math.max(start, Number(node.endLine) || start));
                if (end - start <= 25) {
                    rawText = rawLines.slice(start - 1, end).join('\n').trim();
                }
            }
            if (!rawText) {
                rawText = clashYaml || shareUri || singboxJson;
            }

            return {
                name: finalName,
                protocol: node?.protocol || '',
                region: node?.region || '',
                transport: node?.transport || 'TCP',
                security: node?.security || 'NONE',
                sourceIndex: node?.sourceIndex || 0,
                sourceKind: node?.sourceKind || '',
                startLine: node?.startLine || 0,
                endLine: node?.endLine || node?.startLine || 0,
                rawFormatLabel: payload.rawLabel || (node?.sourceKind === 'remote' ? '上游原始节点' : '编辑器原始源码'),
                formats: {
                    raw: rawText,
                    clash: clashYaml,
                    singbox: singboxJson,
                    uri: shareUri,
                    surge: surgeLine
                }
            };
        };

        const buildPatternMatcherLocal = (patternStr) => {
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
        };

        const buildExcludeMatchersLocal = (excludeRaw) => {
            const stripped = stripCommentsPreservingLines(excludeRaw || '');
            const rules = stripped.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
            return rules.map(buildPatternMatcherLocal).filter(Boolean);
        };

        const LOCAL_COUNTRY_TABLE = [
            ['HK', '香港', 'Hong Kong', '🇭🇰', ['香港', 'Hong Kong', 'HK']],
            ['TW', '台湾', 'Taiwan', '🇹🇼', ['台湾', 'Taiwan', 'TW']],
            ['JP', '日本', 'Japan', '🇯🇵', ['日本', 'Japan', 'JP']],
            ['KR', '韩国', 'Korea', '🇰🇷', ['韩国', 'Korea', 'KR']],
            ['SG', '新加坡', 'Singapore', '🇸🇬', ['新加坡', 'Singapore', 'SG']],
            ['US', '美国', 'United States', '🇺🇸', ['美国', 'United States', 'US']],
            ['GB', '英国', 'United Kingdom', '🇬🇧', ['英国', 'United Kingdom', 'UK', 'GB']],
            ['DE', '德国', 'Germany', '🇩🇪', ['德国', 'Germany']],
            ['FR', '法国', 'France', '🇫🇷', ['法国', 'France']],
            ['RU', '俄罗斯', 'Russia', '🇷🇺', ['俄罗斯', 'Russia']],
            ['CA', '加拿大', 'Canada', '🇨🇦', ['加拿大', 'Canada']],
            ['AU', '澳大利亚', 'Australia', '🇦🇺', ['澳大利亚', 'Australia']],
            ['IN', '印度', 'India', '🇮🇳', ['印度', 'India']],
            ['BR', '巴西', 'Brazil', '🇧🇷', ['巴西', 'Brazil']],
            ['ZA', '南非', 'South Africa', '🇿🇦', ['南非', 'South Africa']],
            ['AR', '阿根廷', 'Argentina', '🇦🇷', ['阿根廷', 'Argentina']],
            ['TR', '土耳其', 'Turkey', '🇹🇷', ['土耳其', 'Turkey']],
            ['NL', '荷兰', 'Netherlands', '🇳🇱', ['荷兰', 'Netherlands']],
            ['CH', '瑞士', 'Switzerland', '🇨🇭', ['瑞士', 'Switzerland']],
            ['SE', '瑞典', 'Sweden', '🇸🇪', ['瑞典', 'Sweden']],
            ['IT', '意大利', 'Italy', '🇮🇹', ['意大利', 'Italy']],
            ['ES', '西班牙', 'Spain', '🇪🇸', ['西班牙', 'Spain']],
            ['IE', '爱尔兰', 'Ireland', '🇮🇪', ['爱尔兰', 'Ireland']],
            ['MY', '马来西亚', 'Malaysia', '🇲🇾', ['马来西亚', 'Malaysia']],
            ['TH', '泰国', 'Thailand', '🇹🇭', ['泰国', 'Thailand']],
            ['VN', '越南', 'Vietnam', '🇻🇳', ['越南', 'Vietnam']],
            ['PH', '菲律宾', 'Philippines', '🇵🇭', ['菲律宾', 'Philippines']],
            ['ID', '印度尼西亚', 'Indonesia', '🇮🇩', ['印度尼西亚', 'Indonesia']],
            ['NZ', '新西兰', 'New Zealand', '🇳🇿', ['新西兰', 'New Zealand']],
            ['AE', '阿联酋', 'United Arab Emirates', '🇦🇪', ['阿联酋', 'United Arab Emirates']]
        ];

        const { LOCAL_COUNTRY_RE, LOCAL_COUNTRY_MAP } = (() => {
            const entries = [];
            for (const [code, zhName, enName, emoji, aliases] of LOCAL_COUNTRY_TABLE) {
                for (const tok of [...aliases, emoji]) {
                    entries.push({
                        code,
                        zhName,
                        enName,
                        emoji,
                        tok,
                        esc: tok.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&')
                    });
                }
            }
            entries.sort((a, b) => b.tok.length - a.tok.length);
            const map = new Map();
            for (const e of entries) {
                const k = e.tok.toLowerCase();
                if (!map.has(k)) map.set(k, e);
            }
            const pats = entries.map(e => (e.tok.length <= 3 && /^[A-Za-z]+$/.test(e.tok)) ? `\\b${e.esc}\\b` : e.esc);
            return { LOCAL_COUNTRY_RE: new RegExp(pats.join('|'), 'i'), LOCAL_COUNTRY_MAP: map };
        })();

        const parseCountryLocal = (nodeName) => {
            if (!nodeName || typeof nodeName !== 'string') return null;
            const m = nodeName.match(LOCAL_COUNTRY_RE);
            return m ? (LOCAL_COUNTRY_MAP.get(m[0].toLowerCase()) || null) : null;
        };

        const compileReplaceRulesLocal = (replaceSpec) => {
            if (!replaceSpec || typeof replaceSpec !== 'string') return [];
            const segs = replaceSpec.split(/(?:;;|\r?\n)+/);
            const out = [];
            for (const rawSeg of segs) {
                const chk = rawSeg.trim();
                if (!chk || chk.startsWith('#') || chk.startsWith('//')) continue;
                const a1 = rawSeg.indexOf('=>');
                const a2 = a1 < 0 ? rawSeg.indexOf('->') : -1;
                const sep = a1 >= 0 ? a1 : a2;
                const rawPat = sep >= 0 ? rawSeg.slice(0, sep) : rawSeg;
                const rawRep = sep >= 0 ? rawSeg.slice(sep + 2) : '';
                const pat = rawPat.trim() ? rawPat.replace(/^\s+/, '') : rawPat;
                if (!pat) continue;
                if (pat.toLowerCase().startsWith('exact:')) {
                    const lit = pat.slice(6);
                    if (lit) out.push(s => s.split(lit).join(rawRep));
                    continue;
                }
                if (pat.length <= 240) {
                    try {
                        const re = new RegExp(pat, 'gi');
                        out.push(s => s.replace(re, rawRep));
                        continue;
                    } catch {}
                }
                out.push(s => s.split(pat).join(rawRep));
            }
            return out;
        };

        const applyReplaceRulesLocal = (name, rules) => {
            if (!name || !rules || rules.length === 0) return name;
            let cur = name;
            for (const fn of rules) cur = fn(cur);
            return cur.trim() || name;
        };

        const LOCAL_TPL_RE = /\$(?:\{([A-Za-z][A-Za-z0-9]*)(?::(\d+))?\}|([A-Za-z]+?)(?::(\d+)|(0\d+))?(?![A-Za-z0-9]))/g;
        const LOCAL_DUP_RE = /([-_\s·.]?)\x00DUP:(\d+)\x00/g;

        const computeNamedListLocal = (entries, { replace = '', prefix = '', suffix = '', rename = '', sourceName = '' } = {}) => {
            const repRules = compileReplaceRulesLocal(replace);
            const hasPfx = typeof prefix === 'string' && prefix.length > 0;
            const hasSfx = typeof suffix === 'string' && suffix.length > 0;
            const tpl = typeof rename === 'string' ? rename.trim() : '';
            if (repRules.length === 0 && !hasPfx && !hasSfx && !tpl) {
                return { names: entries.map(e => e.currentName), renamedMap: new Map() };
            }
            const staged = entries.map((e, idx) => {
                let cur = String(e.currentName || '').trim();
                if (cur && repRules.length > 0) cur = applyReplaceRulesLocal(cur, repRules);
                if (cur && hasPfx && !cur.startsWith(prefix)) cur = `${prefix}${cur}`;
                if (cur && hasSfx && !cur.endsWith(suffix)) cur = `${cur}${suffix}`;
                return { ...e, stageName: cur, index1: idx + 1 };
            });
            if (tpl) {
                const pass1List = staged.map((it) => {
                    const c = parseCountryLocal(it.stageName) || parseCountryLocal(it.origName);
                    const vars = {
                        flag: c?.emoji || '🌐',
                        countryZh: c?.zhName || '其他',
                        countryEn: c?.enName || 'Other',
                        countryCode: c?.code || 'UN',
                        protocol: it.protocol || 'PROXY',
                        source: sourceName || '',
                        name: it.stageName,
                        origName: it.origName || it.stageName,
                        index: it.index1
                    };
                    const p1 = tpl.replace(LOCAL_TPL_RE, (full, bName, bPad, sName, sPad, zPad) => {
                        const k = (bName || sName || '').toLowerCase();
                        const ps = bPad || sPad || (zPad ? String(zPad.length) : '');
                        const pw = ps ? Math.min(6, Math.max(0, parseInt(ps, 10) || 0)) : 0;
                        if (k === 'flag' || k === 'emoji') return vars.flag;
                        if (k === 'country' || k === 'region') return vars.countryZh;
                        if (k === 'countryen') return vars.countryEn;
                        if (k === 'countrycode' || k === 'code') return vars.countryCode;
                        if (k === 'protocol' || k === 'type') return vars.protocol;
                        if (k === 'source') return vars.source;
                        if (k === 'name') return vars.name;
                        if (k === 'origname') return vars.origName;
                        if (k === 'index' || k === 'num') return pw > 0 ? String(vars.index).padStart(pw, '0') : String(vars.index);
                        if (k === 'dupindex') return `\x00DUP:${pw}\x00`;
                        return full;
                    });
                    const gk = p1.replace(LOCAL_DUP_RE, '').replace(/\s{2,}/g, ' ').trim();
                    return { p1, gk };
                });
                const totals = new Map();
                for (const p of pass1List) totals.set(p.gk, (totals.get(p.gk) || 0) + 1);
                const curSeq = new Map();
                pass1List.forEach((p, i) => {
                    const tot = totals.get(p.gk) || 1;
                    const seq = (curSeq.get(p.gk) || 0) + 1;
                    curSeq.set(p.gk, seq);
                    const rendered = p.p1.replace(LOCAL_DUP_RE, (_m, sep, ws) => {
                        if (tot <= 1) return '';
                        const w = parseInt(ws, 10) || 0;
                        const ns = w > 0 ? String(seq).padStart(w, '0') : String(seq);
                        return `${sep || '-'}${ns}`;
                    }).replace(/\s{2,}/g, ' ').trim();
                    staged[i].stageName = rendered || staged[i].stageName || staged[i].currentName;
                });
            }
            const counts = new Map();
            for (const it of staged) if (it.stageName) counts.set(it.stageName, (counts.get(it.stageName) || 0) + 1);
            if ([...counts.values()].some(c => c > 1)) {
                const seen = new Map();
                const used = new Set();
                for (const it of staged) {
                    const base = it.stageName;
                    if (!base || (counts.get(base) || 0) <= 1) {
                        if (base) used.add(base);
                        continue;
                    }
                    let seq = (seen.get(base) || 0) + 1;
                    seen.set(base, seq);
                    if (!tpl && seq === 1 && !used.has(base)) {
                        used.add(base);
                        continue;
                    }
                    const sep = tpl ? '-' : ' ';
                    let cand = `${base}${sep}${seq}`;
                    while (used.has(cand)) { seq += 1; cand = `${base}${sep}${seq}`; }
                    it.stageName = cand;
                    used.add(cand);
                }
            }
            const renamedMap = new Map();
            for (const it of staged) {
                if (it.currentName && it.stageName && it.currentName !== it.stageName && !renamedMap.has(it.currentName)) {
                    renamedMap.set(it.currentName, it.stageName);
                }
            }
            return { names: staged.map(it => it.stageName), renamedMap };
        };

        const buildPreviewCacheBaseLocal = (previewData) => {
            if (!previewData || !Array.isArray(previewData.sources)) return null;
            // Only enable full local recomputation when all non-empty sources include all their nodes in memory
            const hasFullNodes = previewData.sources.every(src =>
                !src.nodeCount || (Array.isArray(src.nodes) && src.nodes.length === src.nodeCount && src.nodes.every(n => n?.nodePayload))
            );
            if (!hasFullNodes) return null;

            return {
                mode: previewData.mode || 'custom',
                sources: previewData.sources.map((src) => {
                    const hadInitialFilter = Boolean(src?.directives?.include || src?.directives?.exclude);
                    return {
                        ...src,
                        directives: src.directives ? { ...src.directives } : null,
                        // If source initially had @include/@exclude at fetch time, narrowing works locally;
                        // clearing an initial fetch-time @include/@exclude requires 1 re-fetch to recover pre-filtered upstream nodes.
                        hadFetchTimeFilter: hadInitialFilter,
                        canRecomputeTransformsLocally: !hadInitialFilter,
                        baseNodes: (src.nodes || []).map((nd) => ({
                            ...nd,
                            baseName: String(nd?.nodePayload?.origName || nd.name || '').trim(),
                            nodePayload: nd.nodePayload ? { ...nd.nodePayload } : null
                        }))
                    };
                })
            };
        };

        const recomputePreviewDataLocal = (base, { dedupeNodes = true, filterInfoNodes = false, excludeNodes = '', nodeReplace = '', nodeRename = '' } = {}) => {
            if (!base || !Array.isArray(base.sources)) return null;
            // Guard: if any source initially had a fetch-time @include/@exclude that was removed or broadened, bail out to Worker
            for (const src of base.sources) {
                if (src.hadFetchTimeFilter && !src.canRecomputeTransformsLocally) {
                    // Still fine when ONLY global filters changed; `applySourcePolicy` already checks `canRecomputeTransformsLocally`.
                }
            }

            const excludeMatchers = buildExcludeMatchersLocal(excludeNodes);
            const nextSources = [];
            const rawCandidates = [];
            const warnings = [];

            for (const src of base.sources) {
                if (src.status === 'passthrough' || (src.status === 'failed' && (!src.baseNodes || src.baseNodes.length === 0))) {
                    nextSources.push({
                        ...src,
                        nodes: []
                    });
                    if (src.reason) {
                        warnings.push(`来源 ${src.index}（${src.kindLabel || '输入源'}）：${src.reason}`);
                    }
                    continue;
                }

                const dir = src.directives || {};
                const incMatcher = src.canRecomputeTransformsLocally ? buildPatternMatcherLocal(dir.include) : null;
                const excMatcher = src.canRecomputeTransformsLocally ? buildPatternMatcherLocal(dir.exclude) : null;
                const prefix = String(dir.prefix || '');
                const suffix = String(dir.suffix || '');
                const perSourceReplace = String(dir.replace || '');
                const perSourceRename = String(dir.rename || '');

                let working = src.baseNodes || [];
                if (src.canRecomputeTransformsLocally && (incMatcher || excMatcher)) {
                    const survived = working.filter((nd) => {
                        const nm = nd.baseName || nd.name || '';
                        if (incMatcher && !incMatcher(nm)) return false;
                        if (excMatcher && excMatcher(nm)) return false;
                        return true;
                    });
                    const neededDialers = new Set(survived.map(nd => nd.nodePayload?.dialerProxy).filter(Boolean));
                    working = neededDialers.size > 0
                        ? working.filter(nd => survived.includes(nd) || neededDialers.has(nd.baseName || nd.name))
                        : survived;
                }

                const srcProtocolCounts = {};
                const srcRegionCounts = {};
                let infoNodeCount = 0;

                const targetDialer = src.canRecomputeTransformsLocally ? String(dir.dialer || '').trim() : '';
                const wantDialerCopy = Boolean(src.canRecomputeTransformsLocally && targetDialer && dir.dialerCopy);

                const buildTransformedNodeItem = (nd, finalName, idxInSrc, explicitDialer = '') => {
                    const effectiveDialer = explicitDialer || (src.canRecomputeTransformsLocally ? '' : (nd.dialerProxy || nd.nodePayload?.dialerProxy || ''));
                    let nextSurge = nd.nodePayload?.surgeLine ? renameSurgeLineLocal(nd.nodePayload.surgeLine, finalName) : '';
                    if (nextSurge && !nextSurge.trimStart().startsWith('#')) {
                        nextSurge = nextSurge.replace(/,\s*underlying-proxy=[^,\r\n]+/g, '');
                        if (effectiveDialer && effectiveDialer !== finalName) {
                            nextSurge += `, underlying-proxy=${effectiveDialer}`;
                        }
                    }
                    let nextClash = nd.nodePayload?.clashObj ? { ...nd.nodePayload.clashObj, name: finalName } : null;
                    if (nextClash) {
                        if (effectiveDialer && effectiveDialer !== finalName) nextClash['dialer-proxy'] = effectiveDialer;
                        else if (src.canRecomputeTransformsLocally && !nd.nodePayload?.origDialer) delete nextClash['dialer-proxy'];
                    }
                    let nextSingbox = nd.nodePayload?.singboxObj ? { ...nd.nodePayload.singboxObj, tag: finalName } : null;
                    if (nextSingbox) {
                        if (effectiveDialer && effectiveDialer !== finalName) nextSingbox.detour = effectiveDialer;
                        else if (src.canRecomputeTransformsLocally && !nd.nodePayload?.origDialer) delete nextSingbox.detour;
                    }
                    const origDialer = String(nd.nodePayload?.origDialer || '');
                    let nextFp = nd.nodePayload?.fingerprint || '';
                    if (nextFp) {
                        const baseFp = origDialer && nextFp.endsWith(`|${origDialer}`)
                            ? nextFp.slice(0, -(origDialer.length + 1))
                            : (nextFp.endsWith('|') ? nextFp.slice(0, -1) : nextFp);
                        nextFp = `${baseFp}|${effectiveDialer || ''}`;
                    }
                    const nextPayload = nd.nodePayload
                        ? {
                            ...nd.nodePayload,
                            fingerprint: nextFp,
                            dialerProxy: effectiveDialer || nd.nodePayload.dialerProxy || '',
                            shareUri: nd.nodePayload.shareUri ? renameShareUriFragmentLocal(nd.nodePayload.shareUri, finalName) : '',
                            surgeLine: nextSurge,
                            clashObj: nextClash,
                            singboxObj: nextSingbox
                        }
                        : null;
                    const item = {
                        ...nd,
                        name: finalName,
                        ...(effectiveDialer ? { dialerProxy: effectiveDialer } : { dialerProxy: undefined }),
                        sourceIndex: src.index,
                        sourceNodeIndex: idxInSrc,
                        nodePayload: nextPayload
                    };
                    if (!effectiveDialer) delete item.dialerProxy;
                    const nextCountry = parseCountryLocal(finalName);
                    item.region = nextCountry ? `${nextCountry.emoji} ${nextCountry.code}` : '🌐 其他';
                    if (item.isInfoHint) infoNodeCount += 1;
                    srcProtocolCounts[item.protocol] = (srcProtocolCounts[item.protocol] || 0) + 1;
                    srcRegionCounts[item.region] = (srcRegionCounts[item.region] || 0) + 1;
                    return item;
                };

                const perSourceNames = src.canRecomputeTransformsLocally
                    ? computeNamedListLocal(
                        working.map(nd => ({
                            currentName: nd.baseName || nd.name || '',
                            origName: nd.baseName || nd.nodePayload?.origName || nd.name || '',
                            protocol: nd.protocol || ''
                        })),
                        {
                            replace: perSourceReplace,
                            prefix,
                            suffix,
                            rename: perSourceRename,
                            sourceName: dir.name || `#${src.index}`
                        }
                    ).names
                    : working.map(nd => nd.name);

                const transformedNodes = [];
                for (let wIdx = 0; wIdx < working.length; wIdx++) {
                    const nd = working[wIdx];
                    const finalName = perSourceNames[wIdx] || nd.name;
                    if (wantDialerCopy) {
                        transformedNodes.push(buildTransformedNodeItem(nd, finalName, transformedNodes.length, ''));
                        if (finalName !== targetDialer) {
                            transformedNodes.push(buildTransformedNodeItem(nd, `${finalName} [链式]`, transformedNodes.length, targetDialer));
                        }
                    } else {
                        const inPlaceDialer = (targetDialer && finalName !== targetDialer) ? targetDialer : '';
                        transformedNodes.push(buildTransformedNodeItem(nd, finalName, transformedNodes.length, inPlaceDialer));
                    }
                }

                let finalStatus = 'ok';
                let finalReason = '';
                if (transformedNodes.length === 0) {
                    finalStatus = 'failed';
                    finalReason = (src.baseNodes && src.baseNodes.length > 0) ? '单源过滤后无剩余节点' : (src.reason || '未解析出有效节点');
                    warnings.push(`来源 ${src.index}（${src.kindLabel || '输入源'}）：${finalReason}`);
                } else if (infoNodeCount === transformedNodes.length) {
                    finalStatus = 'info_only';
                    finalReason = '仅返回套餐到期/流量提示占位节点';
                }

                nextSources.push({
                    ...src,
                    status: finalStatus,
                    reason: finalReason,
                    nodeCount: transformedNodes.length,
                    infoNodeCount,
                    protocolCounts: srcProtocolCounts,
                    regionCounts: srcRegionCounts,
                    nodes: transformedNodes
                });
                rawCandidates.push(...transformedNodes);
            }

            let filteredInfoCount = 0;
            const infoFilteredCandidates = [];
            for (const nd of rawCandidates) {
                if (filterInfoNodes && nd.isInfoHint) {
                    filteredInfoCount += 1;
                    continue;
                }
                infoFilteredCandidates.push({
                    ...nd,
                    excludeTargetName: nd.name || ''
                });
            }

            let allNodes = infoFilteredCandidates;
            let dedupedCount = 0;
            if (dedupeNodes) {
                const seenByFp = new Map();
                const unique = [];
                for (const nd of infoFilteredCandidates) {
                    const fp = nd?.nodePayload?.fingerprint || '';
                    if (!fp) {
                        unique.push(nd);
                        continue;
                    }
                    const isInfo = Boolean(nd.isInfoHint);
                    const regionKey = (!isInfo && nd.region && !nd.region.includes('其他')) ? nd.region : '';
                    const bucket = seenByFp.get(fp);
                    if (!bucket) {
                        const idx = unique.length;
                        unique.push(nd);
                        seenByFp.set(fp, [{ idx, isInfo, regionKey }]);
                        continue;
                    }
                    const infoSlot = !isInfo ? bucket.find(e => e.isInfo) : null;
                    if (infoSlot) {
                        unique[infoSlot.idx] = nd;
                        infoSlot.isInfo = false;
                        infoSlot.regionKey = regionKey;
                        dedupedCount += 1;
                        continue;
                    }
                    const hasDifferentRegion = Boolean(
                        !isInfo && regionKey && bucket.every(e => e.isInfo || (e.regionKey && e.regionKey !== regionKey))
                    );
                    if (hasDifferentRegion) {
                        const idx = unique.length;
                        unique.push(nd);
                        bucket.push({ idx, isInfo, regionKey });
                        continue;
                    }
                    dedupedCount += 1;
                }
                allNodes = unique;
            }

            if ((nodeReplace && nodeReplace.trim()) || (nodeRename && nodeRename.trim())) {
                const { names: globalNames, renamedMap } = computeNamedListLocal(
                    allNodes.map(nd => ({
                        currentName: nd.name || '',
                        origName: nd.nodePayload?.origName || nd.baseName || nd.name || '',
                        protocol: nd.protocol || ''
                    })),
                    {
                        replace: nodeReplace,
                        rename: nodeRename
                    }
                );
                allNodes = allNodes.map((nd, idx) => {
                    const preGlobalName = nd.excludeTargetName || nd.name || '';
                    const nextName = globalNames[idx] || nd.name;
                    const prevDialer = nd.dialerProxy || nd.nodePayload?.dialerProxy || '';
                    const nextDialer = (prevDialer && renamedMap.has(prevDialer)) ? renamedMap.get(prevDialer) : prevDialer;
                    const nextCountry = parseCountryLocal(nextName);
                    const nextRegion = nextCountry ? `${nextCountry.emoji} ${nextCountry.code}` : '🌐 其他';
                    let nextPayload = nd.nodePayload || null;
                    if (nextPayload && (nextName !== nd.name || nextDialer !== prevDialer)) {
                        const nextClash = nextPayload.clashObj ? { ...nextPayload.clashObj, name: nextName } : null;
                        if (nextClash && nextDialer) nextClash['dialer-proxy'] = nextDialer;
                        const nextSingbox = nextPayload.singboxObj ? { ...nextPayload.singboxObj, tag: nextName } : null;
                        if (nextSingbox && nextDialer) nextSingbox.detour = nextDialer;
                        let nextSurge = nextPayload.surgeLine ? renameSurgeLineLocal(nextPayload.surgeLine, nextName) : '';
                        if (nextSurge && nextDialer && nextSurge.includes('underlying-proxy=')) {
                            nextSurge = nextSurge.replace(/underlying-proxy=[^,\r\n]+/, `underlying-proxy=${nextDialer}`);
                        }
                        nextPayload = {
                            ...nextPayload,
                            dialerProxy: nextDialer,
                            shareUri: nextPayload.shareUri ? renameShareUriFragmentLocal(nextPayload.shareUri, nextName) : '',
                            surgeLine: nextSurge,
                            clashObj: nextClash,
                            singboxObj: nextSingbox
                        };
                    }
                    const updated = {
                        ...nd,
                        excludeTargetName: preGlobalName,
                        name: nextName,
                        region: nextRegion,
                        nodePayload: nextPayload
                    };
                    if (nextDialer) updated.dialerProxy = nextDialer;
                    return updated;
                });
            }

            // Keep excluded nodes visible in-place (excluded: true) so rows stay stable for instant strikethrough & 1-click restore,
            // while nodeCount, protocolCounts, regionCounts, and exported subscriptions count strictly active non-excluded nodes.
            let excludedCount = 0;
            allNodes = allNodes.map((nd) => {
                const curName = String(nd.name || '');
                const preName = String(nd.excludeTargetName || curName);
                const isExcluded = excludeMatchers.length > 0 && excludeMatchers.some(
                    m => (curName && m(curName)) || (preName && preName !== curName && m(preName))
                );
                if (isExcluded) excludedCount += 1;
                return {
                    ...nd,
                    excludeTargetName: preName || curName,
                    excluded: isExcluded
                };
            });

            if (filteredInfoCount > 0) {
                warnings.push(`已动态过滤 ${filteredInfoCount} 个套餐到期/流量提示占位节点。`);
            }
            if (excludedCount > 0) {
                warnings.push(`已按排除规则屏蔽 ${excludedCount} 个指定节点。`);
            }
            if (dedupedCount > 0) {
                warnings.push(`已自动合并去重 ${dedupedCount} 个连接参数完全相同的重复节点。`);
            }

            const activeNodes = allNodes.filter(nd => !nd.excluded);
            const protocolCounts = {};
            const regionCounts = {};
            let ssrOrSnellCount = 0;
            let vlessOrAnytlsCount = 0;
            for (const nd of activeNodes) {
                protocolCounts[nd.protocol] = (protocolCounts[nd.protocol] || 0) + 1;
                regionCounts[nd.region] = (regionCounts[nd.region] || 0) + 1;
                if (base.mode !== 'inline') {
                    const cObj = nd?.nodePayload?.clashObj;
                    const pType = String(cObj?.type || nd.protocol || '').toLowerCase();
                    if (['ssr', 'snell', 'mieru', 'sudoku', 'masque'].includes(pType) || cObj?.network === 'xhttp' || cObj?.transport?.type === 'xhttp') {
                        ssrOrSnellCount++;
                    }
                    if (['vless', 'anytls', 'ssr', 'wireguard', 'mieru', 'sudoku', 'masque'].includes(pType)) {
                        vlessOrAnytlsCount++;
                    }
                }
            }
            if (base.mode !== 'inline') {
                if (ssrOrSnellCount > 0) {
                    warnings.push(`含 ${ssrOrSnellCount} 个 SSR/Snell/XHTTP/Mihomo 专属协议节点：Clash Meta 可正常使用，Sing-Box 输出会自动跳过不兼容协议。`);
                }
                if (vlessOrAnytlsCount > 0) {
                    warnings.push(`含 ${vlessOrAnytlsCount} 个 VLESS/AnyTLS/SSR/WireGuard/Mihomo 专属节点：Surge 输出会将其标记为注释并从策略组排除。`);
                }
            }

            const trafficSummary = aggregateTrafficSummaryLocal(nextSources);
            return {
                nodeCount: activeNodes.length,
                dedupedCount,
                filteredInfoCount,
                excludedCount,
                protocolCounts,
                regionCounts,
                sources: nextSources,
                nodes: allNodes.slice(0, 400),
                warnings,
                ...(trafficSummary ? { trafficSummary } : {}),
                mode: base.mode || 'custom'
            };
        };

        return {
            input: '',
            clashMode: 'inline',
            dedupeNodes: true,
            filterInfoNodes: true,
            excludeNodes: '',
            nodeReplace: '',
            nodeRename: '',
            updateIntervalHours: '',
            rulesetMirror: 'gh-proxy',
            clientOnlyShortLink: false,
            rotatingShortCode: false,
            showExcludeEditor: false,
            showNamingEditor: false,
            showGlobalFetchEditor: false,
            validationMessage: '',
            showAdvanced: false,
            activeTab: 'rules',
            selectedRules: [],
            selectedPredefinedRule: 'balanced',
            subconverterCopied: false,
            groupByCountry: false,
            includeAutoSelect: true,
            expandProviders: false,
            enableClashUI: false,
            externalController: '',
            externalUiDownloadUrl: '',
            configType: 'singbox',
            configEditor: '',
            savingConfig: false,
            currentConfigId: '',
            saveConfigText: '',
            savingConfigText: '',
            configContentRequiredText: '',
            configSaveFailedText: '',
            configValidationState: '',
            configValidationMessage: '',
            customUA: '',
            sourcePolicyDraft: createEmptySourcePolicyDraft(),
            sourcePolicySaving: false,
            loading: false,
            previewLoading: false,
            previewData: null,
            _cachedPreviewBase: null,
            previewStale: false,
            previewPanelCollapsed: false,
            showPreviewNodesTable: false,
            nodeSearchQuery: '',
            selectedSourceFilter: 0,
            inspectedSourceIndex: 0,
            inspectedNodeKey: '',
            inspectedNodeContext: '',
            inspectedNodeSourceIndex: 0,
            inspectedNodeSummary: null,
            inspectedNodeLoading: false,
            inspectedNodeError: '',
            inspectedNodeDetail: null,
            inspectedNodeFormat: 'raw',
            nodeSourceCache: {},
            _suppressPreviewClear: false,
            generatedLinks: null,
            shortenedLinks: null,
            shortening: false,
            customShortCode: '',
            parsingUrl: false,
            parseDebounceTimer: null,
            toastMessage: '',
            toastType: 'info',
            toastTimer: null,
            toastActionLabel: '',
            toastActionHandler: null,
            qrModalOpen: false,
            qrModalIsSingleNode: false,
            qrModalNodeList: [],
            qrModalNodeIndex: 0,
            qrModalNodeMeta: '',
            qrModalTitle: '',
            qrModalFieldKey: 'clash',
            qrModalBaseUrl: '',
            qrModalMode: 'raw',
            qrModalUrl: '',
            qrSvgHtml: '',
            previewClashConfigOpen: false,
            localClashApiUrl: 'http://127.0.0.1:9090',
            localClashSecret: '',
            localClashConnected: false,
            _syncedSnapshotsLoaded: false,
            _snapshotDetailCache: {},
            localClashConnecting: false,
            localClashPushing: false,
            localClashProbing: false,
            localClashStatusText: '',
            localClashMode: '',
            nodeDelayMap: {},
            processingText: '',
            convertText: '',
            shortenLinksText: '',
            shorteningText: '',
            showFullLinksText: '',
            snapshotDrawerOpen: false,
            snapshotFilter: 'all',
            snapshotLoading: false,
            snapshotSyncAvailable: true,
            syncedSnapshots: [],
            localSnapshots: [],
            activeSnapshot: null,
            preSnapshotDraft: null,
            diffModalOpen: false,
            diffModalKind: '',
            diffModalTitle: '',
            diffModalSubtitle: '',
            diffModalConfirmLabel: '',
            diffInputSection: null,
            diffBaseConfigSection: null,
            diffPolicyChanges: [],
            _pendingDiffSnapshot: null,
            _savedBaseConfigBaseline: '',
            _savedBaseConfigBaselineType: '',
            _restoringSnapshot: false,
            _lastSyncedConversionSignature: '',
            _lastEffectiveInput: '',
            _lastEffectiveExclude: '',
            _lastEffectiveBaseConfig: '',
            _lastEffectiveConverterInput: '',
            outputTab: 'links',
            linksStale: false,
            activeWorkspace: 'hub',
            showExtendedClientLinks: false,
            inputEditorLocked: false,
            previewLockLabel: '',
            probingSingleLine: 0,
            inspectedNodeOrdinal: -1,
            inspectedIpKey: '',
            inspectedIpContext: 'global',
            inspectedIpSourceIndex: 0,
            inspectedIpOrdinal: -1,
            inspectedIpNode: null,
            inspectedIpLoading: false,
            inspectedIpError: '',
            inspectedIpReport: null,
            nodeIpProbeMap: {},
            nodeIpProbingMap: {},
            converterInput: '',
            converterOutput: '',
            converterTarget: 'clash-meta',
            converterPreviousConfigTarget: 'clash-meta',
            converterScope: 'full',
            converterDebounceTimer: null,
            converterRunning: false,
            converterSkippedExpanded: false,
            converterStats: {
                ok: false,
                detectedFormat: '等待输入',
                totalParsed: 0,
                exportedCount: 0,
                remoteUrlCount: 0,
                skippedNodes: []
            },

            init() {
                if (window.APP_TRANSLATIONS) {
                    this.processingText = window.APP_TRANSLATIONS.processing;
                    this.convertText = window.APP_TRANSLATIONS.convert;
                    this.shortenLinksText = window.APP_TRANSLATIONS.shortenLinks;
                    this.shorteningText = window.APP_TRANSLATIONS.shortening;
                    this.showFullLinksText = window.APP_TRANSLATIONS.showFullLinks;
                    this.saveConfigText = window.APP_TRANSLATIONS.saveConfig;
                    this.savingConfigText = window.APP_TRANSLATIONS.savingConfig;
                    this.configContentRequiredText = window.APP_TRANSLATIONS.configContentRequired;
                    this.configSaveFailedText = window.APP_TRANSLATIONS.configSaveFailed;
                }

                this.input = localStorage.getItem('inputTextarea') || '';
                const savedMode = localStorage.getItem('subsinkerClashMode') || 'inline';
                this.clashMode = (savedMode === 'custom' || savedMode === 'standard') ? 'custom' : 'inline';
                this.dedupeNodes = localStorage.getItem('subsinkerDedupeNodes') !== 'false';
                this.filterInfoNodes = localStorage.getItem('subsinkerFilterInfoNodes') !== 'false';
                this.excludeNodes = localStorage.getItem('subsinkerExcludeNodes') || '';
                this.nodeReplace = localStorage.getItem('subsinkerNodeReplace') || '';
                this.nodeRename = localStorage.getItem('subsinkerNodeRename') || '';
                this.updateIntervalHours = localStorage.getItem('subsinkerUpdateIntervalHours') || '';
                this.showExcludeEditor = Boolean(this.excludeNodes.trim());
                this.showNamingEditor = Boolean(this.nodeReplace.trim() || this.nodeRename.trim());
                this.showAdvanced = localStorage.getItem('advancedToggle') === 'true';
                this.groupByCountry = localStorage.getItem('groupByCountry') === 'true';
                this.includeAutoSelect = localStorage.getItem('includeAutoSelect') !== 'false';
                this.expandProviders = localStorage.getItem('expandProviders') === 'true';
                this.enableClashUI = localStorage.getItem('enableClashUI') === 'true';
                this.externalController = localStorage.getItem('externalController') || '';
                this.externalUiDownloadUrl = localStorage.getItem('externalUiDownloadUrl') || '';
                this.customUA = localStorage.getItem('userAgent') || '';
                this.showGlobalFetchEditor = Boolean(this.customUA.trim());
                this.configEditor = localStorage.getItem('configEditor') || '';
                this.configType = localStorage.getItem('configType') || 'singbox';
                if (typeof window !== 'undefined' && window.SubSinkerEditor) {
                    window.SubSinkerEditor.setConfigType('configEditor', this.configType);
                }
                this._savedBaseConfigBaseline = localStorage.getItem('subsinkerSavedBaseConfigBaseline') || '';
                this._savedBaseConfigBaselineType = localStorage.getItem('subsinkerSavedBaseConfigType') || this.configType;
                this.customShortCode = localStorage.getItem('customShortCode') || '';
                this.rulesetMirror = localStorage.getItem('subsinkerRulesetMirror') || 'gh-proxy';
                this.clientOnlyShortLink = localStorage.getItem('subsinkerClientOnlyShortLink') === 'true';
                this.localClashApiUrl = localStorage.getItem('subsinkerLocalClashApi') || 'http://127.0.0.1:9090';
                this.localClashSecret = localStorage.getItem('subsinkerLocalClashSecret') || '';
                const initialUrlParams = new URLSearchParams(window.location.search);
                this.currentConfigId = initialUrlParams.get('configId') || '';
                if (this.currentConfigId && !this._savedBaseConfigBaseline && this.configEditor) {
                    this._savedBaseConfigBaseline = this.configEditor;
                    this._savedBaseConfigBaselineType = this.configType;
                }

                const resolveInitialWorkspace = () => {
                    try {
                        const path = (typeof window !== 'undefined' && window.location?.pathname) || '/';
                        if (path === '/converter' || path.startsWith('/converter/')) return 'converter';
                        if (path === '/rules' || path.startsWith('/rules/')) return 'rules';
                        const tab = initialUrlParams.get('workspace') || initialUrlParams.get('tab');
                        if (tab === 'converter' || tab === 'rules' || tab === 'hub') return tab;
                    } catch (_) {}
                    return (typeof window !== 'undefined' && window.INITIAL_WORKSPACE) || 'hub';
                };
                this.activeWorkspace = resolveInitialWorkspace();
                if (this.activeWorkspace === 'rules') {
                    this.showAdvanced = true;
                }
                const savedConverterTarget = localStorage.getItem('subsinkerConverterTarget');
                if (savedConverterTarget) {
                    this.converterTarget = savedConverterTarget;
                    if (savedConverterTarget !== 'uri' && savedConverterTarget !== 'base64') {
                        this.converterPreviousConfigTarget = savedConverterTarget;
                    }
                }
                const savedConverterScope = localStorage.getItem('subsinkerConverterScope');
                if (savedConverterScope === 'nodes' || savedConverterScope === 'full') {
                    this.converterScope = savedConverterScope;
                }

                this.applyPredefinedRule();
                this._lastEffectiveInput = compactMixedInputWithLineMapLocal(this.input || '').compacted;
                this._lastEffectiveExclude = compactExcludeRulesLocal(this.excludeNodes || '');
                this._lastEffectiveBaseConfig = compactBaseConfigForCompareLocal(this.configEditor || '', this.configType);
                this._lastEffectiveConverterInput = compactMixedInputWithLineMapLocal(this.converterInput || '').compacted;

                this.$watch('input', val => {
                    localStorage.setItem('inputTextarea', val);
                    if (this._restoringSnapshot) {
                        this._lastEffectiveInput = compactMixedInputWithLineMapLocal(val || '').compacted;
                        this.nodeDelayMap = {};
                        return;
                    }
                    this.markSnapshotDirty();
                    const nextCompacted = compactMixedInputWithLineMapLocal(val || '');
                    if (this._suppressPreviewClear) {
                        this._suppressPreviewClear = false;
                        this._lastEffectiveInput = nextCompacted.compacted;
                        this.validationMessage = '';
                        this.nodeSourceCache = {};
                        this.markLinksStale();
                        return;
                    }
                    // Pure comment / blank-line / whitespace edits do NOT invalidate preview, links, shortlinks, or caches
                    if (nextCompacted.compacted === this._lastEffectiveInput) {
                        if (this.previewData && !this.previewData.isScopedPreview && nextCompacted.lineMap.length > 0) {
                            attachAndRemapPreviewLineNumbersLocal(this.previewData, nextCompacted.lineMap);
                        }
                        if (this._cachedPreviewBase && !this.previewData?.isScopedPreview && nextCompacted.lineMap.length > 0) {
                            attachAndRemapPreviewLineNumbersLocal(this._cachedPreviewBase, nextCompacted.lineMap);
                        }
                        return;
                    }
                    this._lastEffectiveInput = nextCompacted.compacted;
                    this.validationMessage = '';
                    this.nodeSourceCache = {};
                    this.markLinksStale();
                    this.markPreviewStale();
                    this.nodeDelayMap = {};
                    this.handleInputChange(nextCompacted.compacted);
                });
                this.$watch('showAdvanced', val => localStorage.setItem('advancedToggle', val));
                this.$watch('clashMode', val => {
                    localStorage.setItem('subsinkerClashMode', val);
                    this.validationMessage = '';
                    this.nodeSourceCache = {};
                    this.markSnapshotDirty();
                    this.markLinksStale();
                    const hasPassthroughSource = (this.previewData?.sources || []).some(
                        s => s?.directives?.passthrough === 'provider'
                    );
                    if (hasPassthroughSource) {
                        this.markPreviewStale();
                    }
                });
                this.$watch('groupByCountry', val => { localStorage.setItem('groupByCountry', val); this.markSnapshotDirty(); this.markLinksStale(); });
                this.$watch('includeAutoSelect', val => { localStorage.setItem('includeAutoSelect', val); this.markSnapshotDirty(); this.markLinksStale(); });
                this.$watch('expandProviders', val => { localStorage.setItem('expandProviders', val); this.markSnapshotDirty(); this.markLinksStale(); });
                this.$watch('enableClashUI', val => { localStorage.setItem('enableClashUI', val); this.markSnapshotDirty(); this.markLinksStale(); });
                this.$watch('externalController', val => { localStorage.setItem('externalController', val); this.markSnapshotDirty(); this.markLinksStale(); });
                this.$watch('externalUiDownloadUrl', val => { localStorage.setItem('externalUiDownloadUrl', val); this.markSnapshotDirty(); this.markLinksStale(); });
                this.$watch('customUA', val => { this.nodeSourceCache = {}; localStorage.setItem('userAgent', val); this.markSnapshotDirty(); this.markLinksStale(); this.markPreviewStale(); });
                this.$watch('configEditor', val => {
                    localStorage.setItem('configEditor', val);
                    if (this._restoringSnapshot) {
                        this._lastEffectiveBaseConfig = compactBaseConfigForCompareLocal(val || '', this.configType);
                        return;
                    }
                    this.markSnapshotDirty();
                    const nextEffectiveCfg = compactBaseConfigForCompareLocal(val || '', this.configType);
                    if (nextEffectiveCfg === this._lastEffectiveBaseConfig) {
                        return;
                    }
                    this._lastEffectiveBaseConfig = nextEffectiveCfg;
                    this.resetConfigValidation();
                });
                this.$watch('configType', val => {
                    localStorage.setItem('configType', val);
                    this._lastEffectiveBaseConfig = compactBaseConfigForCompareLocal(this.configEditor || '', val);
                    this.resetConfigValidation();
                    this.markSnapshotDirty();
                    if (typeof window !== 'undefined' && window.SubSinkerEditor) {
                        window.SubSinkerEditor.setConfigType('configEditor', val);
                    }
                });
                this.$watch('customShortCode', val => { localStorage.setItem('customShortCode', val); this.markSnapshotDirty(); });
                this.$watch('rulesetMirror', val => { localStorage.setItem('subsinkerRulesetMirror', val || 'gh-proxy'); this.markSnapshotDirty(); this.markLinksStale(); });
                this.$watch('clientOnlyShortLink', val => { localStorage.setItem('subsinkerClientOnlyShortLink', Boolean(val)); this.markSnapshotDirty(); this.markLinksStale(); });
                this.$watch('updateIntervalHours', val => { localStorage.setItem('subsinkerUpdateIntervalHours', String(val || '').trim()); this.markSnapshotDirty(); this.markLinksStale(); this.syncWorkspaceBadge(); });
                this.$watch('nodeReplace', val => {
                    localStorage.setItem('subsinkerNodeReplace', val || '');
                    if (this._restoringSnapshot) return;
                    this.markSnapshotDirty();
                    this.markLinksStale();
                    this.syncWorkspaceBadge();
                    if (!this.recomputePreviewFromCache()) {
                        this.markPreviewStale();
                    }
                    if (this.activeWorkspace === 'converter' && (this.converterInput || '').trim()) {
                        this.scheduleOfflineConvert();
                    }
                });
                this.$watch('nodeRename', val => {
                    localStorage.setItem('subsinkerNodeRename', val || '');
                    if (this._restoringSnapshot) return;
                    this.markSnapshotDirty();
                    this.markLinksStale();
                    this.syncWorkspaceBadge();
                    if (!this.recomputePreviewFromCache()) {
                        this.markPreviewStale();
                    }
                    if (this.activeWorkspace === 'converter' && (this.converterInput || '').trim()) {
                        this.scheduleOfflineConvert();
                    }
                });
                this.$watch('selectedRules', () => { this.markSnapshotDirty(); this.markLinksStale(); });
                this.$watch('selectedPredefinedRule', () => { this.markSnapshotDirty(); this.markLinksStale(); });
                this.$watch('dedupeNodes', val => {
                    localStorage.setItem('subsinkerDedupeNodes', val);
                    this.markSnapshotDirty();
                    this.markLinksStale();
                    if (!this.recomputePreviewFromCache()) {
                        this.markPreviewStale();
                    }
                });
                this.$watch('filterInfoNodes', val => {
                    localStorage.setItem('subsinkerFilterInfoNodes', val);
                    this.markSnapshotDirty();
                    this.markLinksStale();
                    if (!this.recomputePreviewFromCache()) {
                        this.markPreviewStale();
                    }
                });
                this.$watch('excludeNodes', val => {
                    localStorage.setItem('subsinkerExcludeNodes', val);
                    if (this._restoringSnapshot) {
                        this._lastEffectiveExclude = compactExcludeRulesLocal(val || '');
                        return;
                    }
                    this.markSnapshotDirty();
                    const nextEffectiveExclude = compactExcludeRulesLocal(val || '');
                    if (nextEffectiveExclude === this._lastEffectiveExclude) {
                        return;
                    }
                    this._lastEffectiveExclude = nextEffectiveExclude;
                    this.markLinksStale();
                    if (!this.recomputePreviewFromCache()) {
                        this.markPreviewStale();
                    }
                });

                this.$watch('converterInput', (val) => {
                    const raw = typeof val === 'string' ? val : '';
                    if (!raw.trim()) {
                        this._lastEffectiveConverterInput = '';
                        this.scheduleOfflineConvert();
                        return;
                    }
                    const nextEffectiveConv = compactMixedInputWithLineMapLocal(raw).compacted;
                    if (nextEffectiveConv === this._lastEffectiveConverterInput && ((this.converterOutput || '').trim() || !nextEffectiveConv)) {
                        return;
                    }
                    this._lastEffectiveConverterInput = nextEffectiveConv;
                    this.scheduleOfflineConvert();
                });

                if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
                    window.addEventListener('custom-rules-changed', () => {
                        this.markSnapshotDirty();
                        this.markLinksStale();
                    });
                    window.addEventListener('subsinker:open-history', () => {
                        this.snapshotDrawerOpen = true;
                        this.loadSyncedSnapshots();
                    });
                    window.addEventListener('subsinker:workspace-changed', (e) => {
                        const next = e?.detail?.workspace;
                        if (next && next !== this.activeWorkspace) {
                            this.switchWorkspace(next, false);
                        }
                    });
                    window.addEventListener('subsinker:converter-ready', () => {
                        this.syncConverterOutputEditorMode();
                        if ((this.converterInput || '').trim()) {
                            this.runOfflineConvert();
                        }
                    });
                    if (window.__subSinkerProbeSourceListener && typeof window.removeEventListener === 'function') {
                        window.removeEventListener('subsinker:probe-source', window.__subSinkerProbeSourceListener);
                    }
                    window.__subSinkerProbeSourceListener = (e) => {
                        if (!e?.detail || (e.detail.editorId && e.detail.editorId !== 'input')) return;
                        this.previewSingleSource(e.detail);
                    };
                    window.addEventListener('subsinker:probe-source', window.__subSinkerProbeSourceListener);

                    if (window.__subSinkerQrSourceListener && typeof window.removeEventListener === 'function') {
                        window.removeEventListener('subsinker:qr-source', window.__subSinkerQrSourceListener);
                    }
                    window.__subSinkerQrSourceListener = (e) => {
                        if (!e?.detail || (e.detail.editorId && e.detail.editorId !== 'input')) return;
                        this.openEditorSourceQrModal(e.detail);
                    };
                    window.addEventListener('subsinker:qr-source', window.__subSinkerQrSourceListener);
                }

                this.syncConverterOutputEditorMode();
                this.syncWorkspaceBadge();
                this.loadLocalSnapshots();
                if (typeof fetch === 'function') {
                    this.loadSyncedSnapshots();
                }
            },

            notify(message, type = 'info', action = null) {
                if (!message) return;
                this.toastMessage = message;
                this.toastType = type;
                this.toastActionLabel = (action && typeof action.label === 'string') ? action.label : '';
                this.toastActionHandler = (action && typeof action.onClick === 'function') ? action.onClick : null;
                if (this.toastTimer) clearTimeout(this.toastTimer);
                this.toastTimer = setTimeout(() => {
                    this.toastMessage = '';
                    this.toastActionLabel = '';
                    this.toastActionHandler = null;
                }, this.toastActionHandler ? 5200 : 3200);
            },

            triggerToastAction() {
                const fn = this.toastActionHandler;
                if (this.toastTimer) clearTimeout(this.toastTimer);
                this.toastMessage = '';
                this.toastActionLabel = '';
                this.toastActionHandler = null;
                if (typeof fn === 'function') {
                    fn();
                }
            },

            generateRandomShortCode() {
                let token = '';
                if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
                    token = crypto.randomUUID().replace(/-/g, '');
                } else {
                    const hex = '0123456789abcdef';
                    for (let i = 0; i < 32; i++) {
                        token += hex[Math.floor(Math.random() * 16)];
                    }
                }
                this.customShortCode = token;
                this.shortenedLinks = null;
                if (typeof localStorage !== 'undefined' && localStorage.setItem) {
                    localStorage.setItem('customShortCode', token);
                }
                this.notify('已生成全新 32 位随机安全短码，点击发布即可生效', 'success');
                return token;
            },

            getReadableProfileName() {
                const code = (this.customShortCode || '').trim();
                if (!code || code.length >= 20) return 'SubSinker';
                return code;
            },

            getDetectedBadges() {
                return detectSourcesLocal(this.input);
            },

            getInputCommentStatus() {
                if (!this.input || !this.input.trim()) {
                    return { hasComments: false, hasUnclosedBlock: false, onlyComments: false };
                }
                const { hasComments, hasUnclosedBlock } = scanLinesWithComments(this.input);
                const onlyComments = hasComments && !stripCommentsPreservingLines(this.input).trim();
                return { hasComments, hasUnclosedBlock, onlyComments };
            },

            highlightInput(rawInput) {
                return renderHighlightedDocument(rawInput, highlightMixedCodeSpan, { mode: 'mixed' });
            },

            highlightExclude(rawExclude) {
                return renderHighlightedDocument(rawExclude, highlightExcludeCodeSpan, { mode: 'mixed' });
            },

            highlightConfigEditor(rawConfig, cfgType = 'singbox') {
                const mode = cfgType === 'singbox' ? 'json' : 'mixed';
                return renderHighlightedDocument(rawConfig, highlightStructuredSpan, { mode });
            },

            restoreEditorSelection(textareaId, start, end) {
                const apply = () => {
                    if (typeof document === 'undefined') return;
                    const el = document.getElementById(textareaId);
                    if (!el) return;
                    el.focus();
                    if (typeof el.setSelectionRange === 'function') {
                        el.setSelectionRange(start, end);
                    }
                    const pre = el.previousElementSibling;
                    if (pre) {
                        pre.scrollTop = el.scrollTop;
                        pre.scrollLeft = el.scrollLeft;
                    }
                };
                if (typeof this.$nextTick === 'function') {
                    this.$nextTick(apply);
                } else {
                    setTimeout(apply, 0);
                }
            },

            isInputLocked() {
                return Boolean(this.inputEditorLocked || this.previewLoading || this.sourcePolicySaving);
            },

            getInputLockMessage() {
                if (this.previewLockLabel) return this.previewLockLabel;
                if (this.sourcePolicySaving) return '正在写回单源策略并刷新体检，输入区已临时锁定…';
                return '正在执行节点体检，输入区已临时锁定…';
            },

            setEditorInputLocked(locked, probingLine = 0, label = '') {
                const active = Boolean(locked);
                this.inputEditorLocked = active;
                this.probingSingleLine = active ? (Number(probingLine) || 0) : 0;
                this.previewLockLabel = active ? (label || '正在执行节点体检，输入区已临时锁定…') : '';
                if (typeof window !== 'undefined' && window.SubSinkerEditor && typeof window.SubSinkerEditor.setLocked === 'function') {
                    window.SubSinkerEditor.setLocked('input', active, { probingLine: this.probingSingleLine });
                }
            },

            toggleLineComment(field = 'input', textareaId = 'input') {
                if (field === 'input' && this.isInputLocked()) return;
                if (typeof window !== 'undefined' && window.SubSinkerEditor && window.SubSinkerEditor.has(textareaId)) {
                    const defaultPrefix = (field === 'configEditor' && this.configType === 'singbox') ? '// ' : '# ';
                    window.SubSinkerEditor.toggleLineComment(textareaId, defaultPrefix);
                    return;
                }
                const text = String(this[field] || '');
                const el = typeof document !== 'undefined' ? document.getElementById(textareaId) : null;
                if (!text) {
                    const prefix = (field === 'configEditor' && this.configType === 'singbox') ? '// ' : '# ';
                    this[field] = prefix;
                    this.restoreEditorSelection(textareaId, prefix.length, prefix.length);
                    return;
                }

                const selStart = el && typeof el.selectionStart === 'number' ? el.selectionStart : 0;
                const selEnd = el && typeof el.selectionEnd === 'number' ? el.selectionEnd : text.length;
                const lineStartIdx = text.lastIndexOf('\n', Math.max(0, selStart - 1)) + 1;
                const effectiveEnd = (selEnd > selStart && text[selEnd - 1] === '\n') ? selEnd - 1 : selEnd;
                const nextNl = text.indexOf('\n', effectiveEnd);
                const lineEndIdx = nextNl === -1 ? text.length : nextNl;

                const block = text.slice(lineStartIdx, lineEndIdx);
                const blockLines = block.split('\n');
                const nonEmptyLines = blockLines.filter(l => l.trim().length > 0);

                if (nonEmptyLines.length === 0) {
                    const prefix = (field === 'configEditor' && this.configType === 'singbox') ? '// ' : '# ';
                    const updated = `${text.slice(0, lineStartIdx)}${prefix}${text.slice(lineEndIdx)}`;
                    this[field] = updated;
                    this.restoreEditorSelection(textareaId, lineStartIdx + prefix.length, lineStartIdx + prefix.length);
                    return;
                }

                const isSingleCommentLine = (line) => /^\s*(?:\/\/|#|;)/.test(line) && !/^\s*\/\*/.test(line);
                const allCommented = nonEmptyLines.every(isSingleCommentLine);

                let updatedLines;
                if (allCommented) {
                    updatedLines = blockLines.map((line) => {
                        if (!line.trim()) return line;
                        return line.replace(/^(\s*)(?:\/\/\s?|#\s?|;\s?)/, '$1');
                    });
                } else {
                    const preferDoubleSlash = (field === 'configEditor' && this.configType === 'singbox')
                        || (nonEmptyLines.some(l => /^\s*\/\//.test(l)))
                        || (/^\s*\/\//m.test(text) && !/^\s*#/m.test(text));
                    const prefix = preferDoubleSlash ? '// ' : '# ';
                    const minIndent = nonEmptyLines.reduce((min, line) => {
                        const m = line.match(/^[ \t]*/);
                        const len = m ? m[0].length : 0;
                        return Math.min(min, len);
                    }, Infinity);
                    const indentPos = Number.isFinite(minIndent) ? minIndent : 0;
                    updatedLines = blockLines.map((line) => {
                        if (!line.trim()) return line;
                        return `${line.slice(0, indentPos)}${prefix}${line.slice(indentPos)}`;
                    });
                }

                const updatedBlock = updatedLines.join('\n');
                this[field] = `${text.slice(0, lineStartIdx)}${updatedBlock}${text.slice(lineEndIdx)}`;
                const collapsed = selStart === selEnd && blockLines.length === 1;
                const delta = updatedBlock.length - block.length;
                const nextStart = collapsed ? Math.max(lineStartIdx, selStart + delta) : lineStartIdx;
                const nextEnd = collapsed ? nextStart : (lineStartIdx + updatedBlock.length);
                this.restoreEditorSelection(textareaId, nextStart, nextEnd);
            },

            toggleBlockComment(field = 'input', textareaId = 'input') {
                if (field === 'input' && this.isInputLocked()) return;
                if (typeof window !== 'undefined' && window.SubSinkerEditor && window.SubSinkerEditor.has(textareaId)) {
                    window.SubSinkerEditor.toggleBlockComment(textareaId);
                    return;
                }
                const text = String(this[field] || '');
                const el = typeof document !== 'undefined' ? document.getElementById(textareaId) : null;
                if (!text) {
                    this[field] = '/*\n\n*/';
                    this.restoreEditorSelection(textareaId, 3, 3);
                    return;
                }

                const selStart = el && typeof el.selectionStart === 'number' ? el.selectionStart : 0;
                const selEnd = el && typeof el.selectionEnd === 'number' ? el.selectionEnd : text.length;

                let lineStartIdx = text.lastIndexOf('\n', Math.max(0, selStart - 1)) + 1;
                const effectiveEnd = (selEnd > selStart && text[selEnd - 1] === '\n') ? selEnd - 1 : selEnd;
                const nextNl = text.indexOf('\n', effectiveEnd);
                let lineEndIdx = nextNl === -1 ? text.length : nextNl;

                // Inline partial-line selection: wrap/unwrap `/* ... */` inline
                const isInlinePartial = selStart !== selEnd
                    && !text.slice(selStart, selEnd).includes('\n')
                    && (selStart > lineStartIdx || selEnd < lineEndIdx);

                if (isInlinePartial) {
                    const selected = text.slice(selStart, selEnd);
                    const trimmedSel = selected.trim();
                    let replacement;
                    if (trimmedSel.startsWith('/*') && trimmedSel.endsWith('*/') && trimmedSel.length >= 4) {
                        replacement = selected
                            .replace(/^(\s*)\/\*\s?/, '$1')
                            .replace(/\s?\*\/(\s*)$/, '$1');
                    } else {
                        replacement = `/* ${selected} */`;
                    }
                    this[field] = `${text.slice(0, selStart)}${replacement}${text.slice(selEnd)}`;
                    this.restoreEditorSelection(textareaId, selStart, selStart + replacement.length);
                    return;
                }

                // Expand by one line above/below if they are dedicated `/*` and `*/` wrapper lines
                if (lineStartIdx > 0) {
                    const prevLineEnd = lineStartIdx - 1;
                    const prevLineStart = text.lastIndexOf('\n', Math.max(0, prevLineEnd - 1)) + 1;
                    const prevLine = text.slice(prevLineStart, prevLineEnd).trim();
                    const afterStart = lineEndIdx < text.length ? lineEndIdx + 1 : text.length;
                    const afterNl = text.indexOf('\n', afterStart);
                    const afterLineEnd = afterNl === -1 ? text.length : afterNl;
                    const nextLine = lineEndIdx < text.length ? text.slice(afterStart, afterLineEnd).trim() : '';
                    if (prevLine === '/*' && nextLine === '*/') {
                        lineStartIdx = prevLineStart;
                        lineEndIdx = afterLineEnd;
                    }
                }

                const block = text.slice(lineStartIdx, lineEndIdx);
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

                this[field] = `${text.slice(0, lineStartIdx)}${updatedBlock}${text.slice(lineEndIdx)}`;
                this.restoreEditorSelection(textareaId, lineStartIdx, lineStartIdx + updatedBlock.length);
            },

            handleEditorKeydown(event, field = 'input', textareaId = 'input') {
                if (!event) return;
                if (field === 'input' && this.isInputLocked()) {
                    if (typeof event.preventDefault === 'function') event.preventDefault();
                    return;
                }
                const hasMod = Boolean(event.metaKey || event.ctrlKey);
                if (hasMod && !event.shiftKey && !event.altKey && (event.key === '/' || event.code === 'Slash')) {
                    event.preventDefault();
                    this.toggleLineComment(field, textareaId);
                    return;
                }
                const isShiftAltA = event.shiftKey && event.altKey && !hasMod
                    && (event.code === 'KeyA' || event.key === 'A' || event.key === 'a');
                const isModShiftSlash = hasMod && event.shiftKey && !event.altKey
                    && (event.key === '/' || event.key === '?' || event.code === 'Slash');
                if (isShiftAltA || isModShiftSlash) {
                    event.preventDefault();
                    this.toggleBlockComment(field, textareaId);
                }
            },

            fillDemoNodes() {
                if (this.isInputLocked()) return;
                const sep = ':' + '//';
                const u = (scheme, rest) => scheme + sep + rest;
                const host = 'node.example.com';
                const uuid = '11111111-1111-4111-8111-111111111111';
                const toB64 = (str) => {
                    const bytes = new TextEncoder().encode(str);
                    let bin = '';
                    for (const b of bytes) bin += String.fromCharCode(b);
                    return btoa(bin);
                };
                const toSafeB64 = (str) => toB64(str).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

                const vmessPayload = toB64(JSON.stringify({
                    v: '2', ps: '🇺🇸 洛杉矶 GIA-VMess-WS', add: host, port: '443',
                    id: uuid, aid: '0', scy: 'auto', net: 'ws', type: 'none',
                    host, path: '/vmess', tls: 'tls', sni: host
                }));
                const ssAuth = toB64('2022-blake3-aes-128-gcm:demo-ss-key');
                const ssrRaw = `${host}:8388:origin:aes-256-cfb:plain:${toSafeB64('demo-ssr-pass')}/?remarks=${toSafeB64('🇯🇵 大阪 IIJ-SSR')}&obfsparam=${toSafeB64(host)}`;
                const embeddedBase64Block = toB64([
                    u('hy2', `b64-demo@${host}:8443?sni=${host}#${encodeURIComponent('🇫🇷 巴黎 Base64块-Hy2')}`),
                    u('trojan', `b64-pass@${host}:443?sni=${host}#${encodeURIComponent('🇨🇦 多伦多 Base64块-Trojan')}`)
                ].join('\n'));

                const samples = [
                    '# 支持传统单行注释（#、//、; 及行尾 // 备注）与 /* ... */ 多行块注释',
                    '/*',
                    ' * 暂存归档（被多行块注释包裹的订阅与节点将自动忽略，随时取消注释恢复启用）：',
                    ` * ${u('https', 'expired-airport.example.com/api/v1/client/subscribe?token=archived')}`,
                    ' */',
                    `${u('vless', `${uuid}@${host}:443?encryption=none&security=reality&pbk=demoPublicKey123&sid=01&fp=chrome&flow=xtls-rprx-vision&type=tcp&sni=${host}#${encodeURIComponent('🇯🇵 东京 DMIT-VLESS-Reality')}`)} // 主力低延迟`,
                    u('vmess', vmessPayload),
                    u('hy2', `demo-hy2-pass@${host}:8443?sni=${host}&obfs=salamander&obfs-password=demo-obfs#${encodeURIComponent('🇸🇬 新加坡 BGP-Hysteria2')}`),
                    u('hysteria', `${host}:36712?protocol=udp&auth=demo-hy1&peer=${host}&upmbps=100&downmbps=300#${encodeURIComponent('🇰🇷 首尔 KT-Hysteria1')}`),
                    u('trojan', `demo-trojan-pass@${host}:443?security=tls&type=grpc&serviceName=grpc&sni=${host}#${encodeURIComponent('🇭🇰 香港 HKT-Trojan-gRPC')}`),
                    u('ss', `${ssAuth}@${host}:8388#${encodeURIComponent('🇹🇼 台北 HiNet-SS2022')}`),
                    u('ssr', toSafeB64(ssrRaw)),
                    u('tuic', `${uuid}:demo-tuic-pass@${host}:443?sni=${host}&congestion_control=bbr&alpn=h3#${encodeURIComponent('🇩🇪 法兰克福 TUIC-v5')}`),
                    u('anytls', `demo-anytls-pass@${host}:443?sni=${host}&fp=chrome#${encodeURIComponent('🇬🇧 伦敦 AnyTLS')}`),
                    u('socks5', `resi_user:resi_pass@${host}:1080#${encodeURIComponent('🇺🇸 硅谷 家宽-SOCKS5')}`),
                    u('https-proxy', `isp_user:isp_pass@${host}:8443?sni=${host}#${encodeURIComponent('🇯🇵 品川 家宽-HTTPS')}`),
                    u('wireguard', `demoPrivKeyBase64@${host}:51820?publicKey=demoPubKeyBase64&address=10.0.0.2/32,fd00::2/128&mtu=1420&reserved=1,2,3#${encodeURIComponent('🇳🇱 阿姆斯特丹 WireGuard')}`),
                    embeddedBase64Block,
                    `- { name: "🇭🇰 香港 内联YAML-Snell", type: snell, server: ${host}, port: 6160, psk: demo-snell-psk, version: 4 } # 内联 YAML`,
                    `{"tag": "🇦🇺 悉尼 内联JSON-SOCKS5", "type": "socks", "server": "${host}", "server_port": 1085, "username": "demo", "password": "secret"} // 内联 JSON`,
                    `🇮🇳 孟买 内联Surge-Trojan = trojan, ${host}, 443, password=demo-surge-pass, sni=${host}`
                ];
                this.input = samples.join('\n');
                this.notify('已填入全协议、单行/多行注释与异构格式完整示例（17 个有效节点）', 'success');
            },

            cleanAndDedupeInput() {
                if (this.isInputLocked()) return;
                if (!this.input || !this.input.trim()) return;
                const rawLines = this.input.split(/\r?\n/);
                const strippedLines = stripCommentsPreservingLines(this.input).split(/\r?\n/);
                const { lines: scanned } = scanLinesWithComments(this.input);
                const seenUris = new Set();
                const cleaned = [];
                let removed = 0;

                for (let idx = 0; idx < rawLines.length; idx++) {
                    const raw = rawLines[idx];
                    const trimmedRaw = raw.trim();
                    const tokens = scanned[idx]?.tokens || [];
                    const hasCommentOnLine = tokens.some(tok => tok.type === 'comment');
                    const activePart = (strippedLines[idx] || '').trim();

                    if (!trimmedRaw) {
                        removed++;
                        continue;
                    }
                    if (!activePart && hasCommentOnLine) {
                        cleaned.push(raw.replace(/[ \t]+$/, ''));
                        continue;
                    }
                    if (/^[a-z][a-z0-9+.-]*:\/\//i.test(activePart)) {
                        if (seenUris.has(activePart)) {
                            removed++;
                            continue;
                        }
                        seenUris.add(activePart);
                        cleaned.push(hasCommentOnLine ? raw.trim() : activePart);
                    } else {
                        cleaned.push(raw.replace(/[ \t]+$/, ''));
                    }
                }
                this.input = cleaned.join('\n');
                this.notify(removed > 0 ? `已清理并去重 ${removed} 行冗余内容（所有注释已完整保留）` : '输入格式已整洁，无重复链接', 'success');
            },

            runNodeHealthCheck() {
                if (this.isInputLocked()) return Promise.resolve();
                if (!(this.input || '').trim()) {
                    this.validationMessage = '请先粘贴或输入至少一条订阅地址或节点链接。';
                    this.notify(this.validationMessage, 'error');
                    if (typeof window !== 'undefined' && window.SubSinkerEditor && window.SubSinkerEditor.getView('input')) {
                        window.SubSinkerEditor.getView('input').focus();
                    } else if (typeof document !== 'undefined') {
                        document.getElementById('input')?.focus();
                    }
                    return Promise.resolve();
                }
                return this.previewNodes();
            },

            async previewNodes(preserveTableState = false) {
                if (this.previewLoading) return;
                if (!this.input || !this.input.trim()) return;
                const { compacted: cleanConfig, lineMap } = compactMixedInputWithLineMapLocal(this.input);
                if (!cleanConfig) {
                    this.validationMessage = '当前输入仅包含注释，请至少取消注释或输入一条有效订阅/节点。';
                    this.notify(this.validationMessage, 'error');
                    return;
                }
                const cleanExclude = compactExcludeRulesLocal(this.excludeNodes);
                this._lastEffectiveInput = cleanConfig;
                this._lastEffectiveExclude = cleanExclude;
                this.previewLoading = true;
                if (!this.sourcePolicySaving) {
                    this.setEditorInputLocked(true, 0, '正在体检全部输入源，输入区已临时锁定…');
                }
                try {
                    const response = await fetch('/api/preview', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                            config: cleanConfig,
                            mode: this.clashMode,
                            ua: this.customUA,
                            dedupe: this.dedupeNodes,
                            filterInfoNodes: this.filterInfoNodes,
                            exclude: cleanExclude,
                            replace: this.nodeReplace || '',
                            rename: (this.nodeRename || '').trim(),
                            includeNodePayloads: true
                        })
                    });
                    if (response.status === 401) {
                        this.notify('登录会话已过期，正在返回登录页…', 'error');
                        if (typeof window !== 'undefined' && window.location?.reload) {
                            setTimeout(() => window.location.reload(), 600);
                        }
                        return;
                    }
                    if (!response.ok) {
                        throw new Error(await response.text());
                    }
                    const freshData = attachAndRemapPreviewLineNumbersLocal(await response.json(), lineMap);
                    freshData.isScopedPreview = false;
                    freshData.scopedSourceLine = 0;
                    freshData.scopedLabel = '';
                    this._cachedPreviewBase = buildPreviewCacheBaseLocal(freshData);
                    if (this._cachedPreviewBase && cleanExclude) {
                        const localHydrated = recomputePreviewDataLocal(this._cachedPreviewBase, {
                            dedupeNodes: Boolean(this.dedupeNodes),
                            filterInfoNodes: Boolean(this.filterInfoNodes),
                            excludeNodes: this.excludeNodes || '',
                            nodeReplace: this.nodeReplace || '',
                            nodeRename: this.nodeRename || ''
                        });
                        if (localHydrated) {
                            for (const w of (freshData.warnings || [])) {
                                if (!localHydrated.warnings.includes(w)) localHydrated.warnings.push(w);
                            }
                            localHydrated.isScopedPreview = false;
                            localHydrated.scopedSourceLine = 0;
                            localHydrated.scopedLabel = '';
                            this.previewData = localHydrated;
                        } else {
                            this.previewData = freshData;
                        }
                    } else {
                        this.previewData = freshData;
                    }
                    this.previewStale = false;
                    this.previewPanelCollapsed = false;
                    this.nodeSourceCache = {};
                    this.outputTab = 'preview';
                    if (!preserveTableState) {
                        this.showPreviewNodesTable = true;
                        this.nodeSearchQuery = '';
                        this.selectedSourceFilter = 0;
                        this.inspectedSourceIndex = 0;
                        this.closeInspectedNode();
                        this.closeInspectedIpNode();
                        this.scrollToOutput('node-preview-panel');
                    } else {
                        if (this.inspectedNodeKey) this.closeInspectedNode();
                        if (this.inspectedIpKey) this.closeInspectedIpNode();
                    }
                    // Simple node previews are recorded strictly on this device (localStorage), never synced to backend KV.
                    this.recordLocalPreviewSnapshot(this.previewData);
                } catch (error) {
                    this.validationMessage = error?.message || '节点体检失败';
                    this.notify(this.validationMessage, 'error');
                } finally {
                    this.previewLoading = false;
                    if (!this.sourcePolicySaving) {
                        this.setEditorInputLocked(false);
                    }
                }
            },

            async previewSingleSource(detail = {}) {
                if (this.isInputLocked()) return;
                if (!this.input || !this.input.trim()) return;
                const rawLines = String(this.input).split(/\r?\n/);
                const anchorLine = Math.max(1, Math.min(rawLines.length, Number(detail.startLine) || 1));
                const sliceStart = Math.max(1, Math.min(anchorLine, Number(detail.directiveStartLine) || anchorLine));
                const sliceEnd = Math.min(rawLines.length, Math.max(anchorLine, Number(detail.endLine) || anchorLine));
                const slicedText = rawLines.slice(sliceStart - 1, sliceEnd).join('\n');
                const { compacted: cleanSlice, lineMap: localLineMap } = compactMixedInputWithLineMapLocal(slicedText);
                if (!cleanSlice) {
                    this.notify('该行当前无有效订阅或节点内容', 'error');
                    return;
                }
                const lineOffset = sliceStart - 1;
                const globalLineMap = localLineMap.map((entry) => (
                    entry && typeof entry === 'object'
                        ? {
                            ...entry,
                            startLine: (Number(entry.startLine) || 1) + lineOffset,
                            endLine: (Number(entry.endLine) || Number(entry.startLine) || 1) + lineOffset
                        }
                        : entry
                ));
                const fullCompacted = compactMixedInputWithLineMapLocal(this.input).compacted;
                const cleanExclude = compactExcludeRulesLocal(this.excludeNodes);
                this._lastEffectiveInput = fullCompacted;
                this._lastEffectiveExclude = cleanExclude;

                const lockMsg = `正在体检第 ${anchorLine} 行${detail.kind === 'remote' ? '订阅源' : '节点'}，输入区已临时锁定…`;
                this.previewLoading = true;
                this.setEditorInputLocked(true, anchorLine, lockMsg);
                try {
                    const response = await fetch('/api/preview', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                            config: cleanSlice,
                            mode: this.clashMode,
                            ua: this.customUA,
                            dedupe: this.dedupeNodes,
                            filterInfoNodes: this.filterInfoNodes,
                            exclude: cleanExclude,
                            replace: this.nodeReplace || '',
                            rename: (this.nodeRename || '').trim(),
                            includeNodePayloads: true
                        })
                    });
                    if (response.status === 401) {
                        this.notify('登录会话已过期，正在返回登录页…', 'error');
                        if (typeof window !== 'undefined' && window.location?.reload) {
                            setTimeout(() => window.location.reload(), 600);
                        }
                        return;
                    }
                    if (!response.ok) {
                        throw new Error(await response.text());
                    }
                    const freshData = attachAndRemapPreviewLineNumbersLocal(await response.json(), globalLineMap);
                    const totalSources = Number(detail.totalSources) || 1;
                    freshData.isScopedPreview = totalSources > 1;
                    freshData.scopedSourceLine = anchorLine;
                    freshData.scopedLabel = detail.label
                        ? `第 ${anchorLine} 行 · ${detail.label}`
                        : `第 ${anchorLine} 行`;
                    this._cachedPreviewBase = buildPreviewCacheBaseLocal(freshData);
                    if (this._cachedPreviewBase && cleanExclude) {
                        const localHydrated = recomputePreviewDataLocal(this._cachedPreviewBase, {
                            dedupeNodes: Boolean(this.dedupeNodes),
                            filterInfoNodes: Boolean(this.filterInfoNodes),
                            excludeNodes: this.excludeNodes || '',
                            nodeReplace: this.nodeReplace || '',
                            nodeRename: this.nodeRename || ''
                        });
                        if (localHydrated) {
                            for (const w of (freshData.warnings || [])) {
                                if (!localHydrated.warnings.includes(w)) localHydrated.warnings.push(w);
                            }
                            localHydrated.isScopedPreview = freshData.isScopedPreview;
                            localHydrated.scopedSourceLine = freshData.scopedSourceLine;
                            localHydrated.scopedLabel = freshData.scopedLabel;
                            this.previewData = localHydrated;
                        } else {
                            this.previewData = freshData;
                        }
                    } else {
                        this.previewData = freshData;
                    }
                    this.previewStale = false;
                    this.previewPanelCollapsed = false;
                    this.nodeSourceCache = {};
                    this.outputTab = 'preview';
                    this.nodeSearchQuery = '';
                    this.selectedSourceFilter = 0;
                    this.closeInspectedNode();
                    this.closeInspectedIpNode();
                    if (Array.isArray(freshData.sources) && freshData.sources.length === 1) {
                        const firstSrc = freshData.sources[0];
                        this.inspectedSourceIndex = firstSrc.index;
                        this.loadSourcePolicyDraft(firstSrc);
                        this.showPreviewNodesTable = true;
                    } else {
                        this.inspectedSourceIndex = 0;
                    }
                    this.scrollToOutput('node-preview-panel');
                    this.notify(`第 ${anchorLine} 行单源体检完成（解析 ${freshData.nodeCount || 0} 个有效节点）`, 'success');
                } catch (error) {
                    this.validationMessage = error?.message || '单源节点体检失败';
                    this.notify(this.validationMessage, 'error');
                } finally {
                    this.previewLoading = false;
                    if (!this.sourcePolicySaving) {
                        this.setEditorInputLocked(false);
                    }
                }
            },

            recomputePreviewFromCache() {
                if (!this._cachedPreviewBase || this.previewStale || !this.previewData) {
                    return false;
                }
                const prevScoped = Boolean(this.previewData.isScopedPreview);
                const prevScopedLine = this.previewData.scopedSourceLine || 0;
                const prevScopedLabel = this.previewData.scopedLabel || '';
                const nextPreview = recomputePreviewDataLocal(this._cachedPreviewBase, {
                    dedupeNodes: Boolean(this.dedupeNodes),
                    filterInfoNodes: Boolean(this.filterInfoNodes),
                    excludeNodes: this.excludeNodes || '',
                    nodeReplace: this.nodeReplace || '',
                    nodeRename: this.nodeRename || ''
                });
                if (!nextPreview) return false;
                nextPreview.isScopedPreview = prevScoped;
                nextPreview.scopedSourceLine = prevScopedLine;
                nextPreview.scopedLabel = prevScopedLabel;
                this.previewData = nextPreview;
                this.nodeSourceCache = {};
                if (this.inspectedNodeKey) {
                    this.closeInspectedNode();
                }
                return true;
            },

            togglePreviewNodesTable() {
                this.showPreviewNodesTable = !this.showPreviewNodesTable;
            },

            getNodesTableToggleLabel() {
                const total = this.previewData?.nodes?.length || 0;
                const matched = this.getFilteredPreviewNodes().length;
                const action = this.showPreviewNodesTable ? '收起清单' : '展开清单';
                return `${action} (${matched}/${total})`;
            },

            togglePreviewPanelCollapse() {
                this.previewPanelCollapsed = !this.previewPanelCollapsed;
            },

            togglePreviewClashConfigPanel() {
                if (this.previewPanelCollapsed) {
                    this.previewPanelCollapsed = false;
                    this.previewClashConfigOpen = true;
                } else {
                    this.previewClashConfigOpen = !this.previewClashConfigOpen;
                }
            },

            collapsePreviewPanel() {
                this.previewData = null;
                this._cachedPreviewBase = null;
                this.previewStale = false;
                this.previewPanelCollapsed = false;
                this.showPreviewNodesTable = false;
                this.nodeSearchQuery = '';
                this.selectedSourceFilter = 0;
                this.inspectedSourceIndex = 0;
                this.nodeSourceCache = {};
                this.closeInspectedNode();
                this.closeInspectedIpNode();
                this.previewClashConfigOpen = false;
            },

            collapseSubscriptionResults() {
                this.generatedLinks = null;
                this.shortenedLinks = null;
                this.linksStale = false;
            },

            toCountEntries(countsObj) {
                if (!countsObj || typeof countsObj !== 'object') return [];
                return Object.entries(countsObj).map(([label, count]) => ({ label, count }));
            },

            getNodeInspectKey(node, context = 'global', fallbackOrdinal = -1) {
                if (!node) return '';
                const sIdx = Number(node.sourceIndex) || 0;
                const nOrd = typeof node.sourceNodeIndex === 'number' ? node.sourceNodeIndex : fallbackOrdinal;
                return `${context}:${sIdx}:${nOrd}:${node.name || ''}`;
            },

            isInspectedNode(node, context = 'global', fallbackOrdinal = -1) {
                if (!this.inspectedNodeKey || !node) return false;
                return this.inspectedNodeKey === this.getNodeInspectKey(node, context, fallbackOrdinal);
            },

            closeInspectedNode() {
                this.inspectedNodeKey = '';
                this.inspectedNodeContext = '';
                this.inspectedNodeSourceIndex = 0;
                this.inspectedNodeSummary = null;
                this.inspectedNodeDetail = null;
                this.inspectedNodeError = '';
                this.inspectedNodeLoading = false;
            },

            getNodeServerHost(node) {
                if (!node || typeof node !== 'object') return '';
                const direct = node?.nodePayload?.clashObj?.server
                    || node?.nodePayload?.singboxObj?.server
                    || node?.server
                    || '';
                if (direct) return String(direct).trim();
                const shareUri = String(node?.nodePayload?.shareUri || '').trim();
                if (shareUri && shareUri.includes(':' + '//')) {
                    try {
                        const parsed = new URL(shareUri);
                        if (parsed.hostname) return parsed.hostname.replace(/^\[|\]$/g, '');
                    } catch {
                        // Ignore non-standard base64 vmess:// share URIs; backend will resolve from config
                    }
                }
                return '';
            },

            getNodeIpStoreKey(node, fallbackOrdinal = -1) {
                const host = this.getNodeServerHost(node);
                if (host) return `host:${host.toLowerCase()}`;
                const sIdx = Number(node?.sourceIndex) || 0;
                const nOrd = typeof node?.sourceNodeIndex === 'number' ? node.sourceNodeIndex : fallbackOrdinal;
                return `node:${sIdx}:${nOrd}:${node?.name || ''}`;
            },

            getNodeIpInspectKey(node, context = 'global', fallbackOrdinal = -1) {
                const sIdx = Number(node?.sourceIndex) || 0;
                const nOrd = typeof node?.sourceNodeIndex === 'number' ? node.sourceNodeIndex : fallbackOrdinal;
                return `${context}:${sIdx}:${nOrd}:${node?.name || ''}`;
            },

            isInspectedIpNode(node, context = 'global', fallbackOrdinal = -1) {
                if (!node || !this.inspectedIpKey) return false;
                return this.inspectedIpKey === this.getNodeIpInspectKey(node, context, fallbackOrdinal);
            },

            getNodeIpReport(node, fallbackOrdinal = -1) {
                if (!node || !this.nodeIpProbeMap) return null;
                return this.nodeIpProbeMap[this.getNodeIpStoreKey(node, fallbackOrdinal)] || null;
            },

            isNodeIpProbing(node, fallbackOrdinal = -1) {
                if (!node || !this.nodeIpProbingMap) return false;
                return Boolean(this.nodeIpProbingMap[this.getNodeIpStoreKey(node, fallbackOrdinal)]);
            },

            getNodeIpBadgeText(node, fallbackOrdinal = -1) {
                if (!node || node.isInfoHint) return '';
                if (this.isNodeIpProbing(node, fallbackOrdinal)) return 'IP探测中…';
                const rep = this.getNodeIpReport(node, fallbackOrdinal);
                if (!rep) return '';
                const p = rep.purity || {};
                const parts = [];
                if (typeof p.score === 'number') parts.push(`${p.score}分`);
                if (p.pseudoResi) {
                    parts.push('伪家宽');
                } else if (p.ipType === 'residential') {
                    parts.push(p.nativeVerdict === 'native' ? '原生家宽' : '家宽');
                } else if (p.ipType === 'isp') {
                    parts.push(p.nativeVerdict === 'native' ? '原生宽带' : '运营商宽带');
                } else if (p.ipType === 'mobile') {
                    parts.push('移动蜂窝');
                } else if (p.ipType === 'hosting' || p.ipType === 'datacenter') {
                    parts.push('机房');
                } else if (p.ipTypeLabel && p.ipTypeLabel !== '未知类型' && p.ipTypeLabel !== '待确认') {
                    parts.push(p.ipTypeLabel);
                }
                const cc = rep?.location?.countryCode || '';
                if (parts.length === 0 && cc) parts.push(cc);
                return parts.join(' · ') || rep.ip || '';
            },

            getNodeIpBadgeClass(node, fallbackOrdinal = -1) {
                if (this.isNodeIpProbing(node, fallbackOrdinal)) {
                    return 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-700';
                }
                const rep = this.getNodeIpReport(node, fallbackOrdinal);
                if (!rep) return '';
                return this.getIpScoreBadgeClass(rep);
            },

            getIpScoreBadgeClass(report) {
                const p = report?.purity || {};
                if (p.pseudoResi || (typeof p.score === 'number' && p.score < 50) || (p.dnsblHits || 0) >= 3) {
                    return 'bg-rose-50 dark:bg-rose-950/70 text-rose-700 dark:text-rose-300 border-rose-200/80 dark:border-rose-800/60';
                }
                if ((typeof p.score === 'number' && p.score >= 80 && (p.dnsblHits || 0) === 0) || (p.ipType === 'residential' && !p.pseudoResi)) {
                    return 'bg-emerald-50 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300 border-emerald-200/80 dark:border-emerald-800/60';
                }
                if ((typeof p.score === 'number' && p.score < 75) || (p.dnsblHits || 0) > 0) {
                    return 'bg-amber-50 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300 border-amber-200/80 dark:border-amber-800/60';
                }
                return 'bg-cyan-50 dark:bg-cyan-950/70 text-cyan-700 dark:text-cyan-300 border-cyan-200/80 dark:border-cyan-800/60';
            },

            getIpDisplaySignals(report) {
                const list = report?.purity?.signals;
                if (!Array.isArray(list)) return [];
                return list.slice(0, 6);
            },

            getIpRiskSignals(report) {
                const list = report?.purity?.signals;
                if (!Array.isArray(list)) return [];
                return list.filter(item => item && item.isRisk);
            },

            formatIpLocationText(report) {
                if (!report) return '-';
                const loc = report.location || {};
                const parts = [loc.countryName, loc.region, loc.city]
                    .map(v => String(v || '').trim())
                    .filter(Boolean);
                const deduped = [];
                for (const p of parts) {
                    if (!deduped.includes(p)) deduped.push(p);
                }
                if (deduped.length > 0) {
                    return loc.countryCode && !deduped.includes(loc.countryCode)
                        ? `${deduped.join(' · ')} (${loc.countryCode})`
                        : deduped.join(' · ');
                }
                return loc.countryCode || '未知地区';
            },

            formatIpAsnText(report) {
                if (!report) return '-';
                const parts = [];
                if (report.asn) parts.push(`AS${report.asn}`);
                const orgLabel = String(report.isp || report.org || '').trim();
                if (orgLabel) parts.push(orgLabel);
                return parts.join(' · ') || '未知自治系统';
            },

            getIpReportExternalUrl(report, provider = 'ipsb') {
                if (provider === 'ipx' && report?.externalLinks?.ipxAl) {
                    return report.externalLinks.ipxAl;
                }
                if (provider !== 'ipx' && report?.externalLinks?.ipSb) {
                    return report.externalLinks.ipSb;
                }
                const ip = String(report?.ip || '').trim();
                if (!ip) return '#';
                const scheme = ['https:', '//'].join('');
                if (provider === 'ipx') {
                    return `${scheme}ipx.al/${encodeURIComponent(ip)}`;
                }
                return `${scheme}ip.sb/ip/${encodeURIComponent(ip)}`;
            },

            closeInspectedIpNode() {
                this.inspectedIpKey = '';
                this.inspectedIpNode = null;
                this.inspectedIpReport = null;
                this.inspectedIpError = '';
                this.inspectedIpLoading = false;
            },

            copyProbedIp() {
                const ip = String(this.inspectedIpReport?.ip || '').trim();
                if (!ip) return;
                this.copyToClipboard(ip, `已复制节点 IP: ${ip}`);
            },

            async toggleProbeNodeIp(node, context = 'global', fallbackOrdinal = -1) {
                if (!node || node.isInfoHint) return;
                const key = this.getNodeIpInspectKey(node, context, fallbackOrdinal);
                if (this.inspectedIpKey === key) {
                    this.closeInspectedIpNode();
                    return;
                }
                this.inspectedIpKey = key;
                this.inspectedIpContext = context;
                this.inspectedIpSourceIndex = Number(node.sourceIndex) || 0;
                this.inspectedIpOrdinal = fallbackOrdinal;
                this.inspectedIpNode = node;
                this.inspectedIpError = '';
                await this.runNodeIpProbe(node, false, fallbackOrdinal);
            },

            async runNodeIpProbe(node, bypassCache = false, fallbackOrdinal = -1) {
                if (!node || node.isInfoHint) return null;
                const storeKey = this.getNodeIpStoreKey(node, fallbackOrdinal);
                if (!bypassCache && this.nodeIpProbeMap && this.nodeIpProbeMap[storeKey]) {
                    const cached = this.nodeIpProbeMap[storeKey];
                    this.inspectedIpReport = cached;
                    this.inspectedIpLoading = false;
                    this.inspectedIpError = '';
                    return cached;
                }
                this.inspectedIpLoading = true;
                this.inspectedIpError = '';
                this.nodeIpProbingMap = { ...(this.nodeIpProbingMap || {}), [storeKey]: true };
                try {
                    const host = this.getNodeServerHost(node);
                    const payload = {
                        host,
                        ua: this.customUA,
                        sourceIndex: Number(node.sourceIndex) || 0,
                        nodeName: node.name || '',
                        nodeOrdinal: typeof node.sourceNodeIndex === 'number' ? node.sourceNodeIndex : fallbackOrdinal,
                        bypassCache: Boolean(bypassCache)
                    };
                    if (!host && this.input) {
                        payload.config = compactMixedInputWithLineMapLocal(this.input).compacted;
                    }
                    const response = await fetch('/api/ip-probe', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify(payload)
                    });
                    if (response.status === 401) {
                        this.notify('登录会话已过期，正在返回登录页…', 'error');
                        if (typeof window !== 'undefined' && window.location?.reload) {
                            setTimeout(() => window.location.reload(), 600);
                        }
                        return null;
                    }
                    const data = await response.json().catch(() => null);
                    if (!response.ok || !data || !data.ok) {
                        throw new Error(data?.error || `IP 质量探测失败 (HTTP ${response.status})`);
                    }
                    const nextMap = { ...(this.nodeIpProbeMap || {}), [storeKey]: data };
                    if (data.host) {
                        nextMap[`host:${String(data.host).toLowerCase()}`] = data;
                    }
                    if (data.ip) {
                        nextMap[`host:${String(data.ip).toLowerCase()}`] = data;
                    }
                    this.nodeIpProbeMap = nextMap;
                    this.inspectedIpReport = data;
                    return data;
                } catch (err) {
                    const msg = err?.message || '节点 IP 质量探测失败';
                    this.inspectedIpError = msg;
                    this.notify(msg, 'error');
                    return null;
                } finally {
                    this.inspectedIpLoading = false;
                    const nextProbing = { ...(this.nodeIpProbingMap || {}) };
                    delete nextProbing[storeKey];
                    this.nodeIpProbingMap = nextProbing;
                }
            },

            async toggleInspectNode(node, context = 'global', fallbackOrdinal = -1) {
                if (!node) return;
                const key = this.getNodeInspectKey(node, context, fallbackOrdinal);
                if (this.inspectedNodeKey === key) {
                    this.closeInspectedNode();
                    return;
                }

                const sIdx = Number(node.sourceIndex) || 0;
                const nOrd = typeof node.sourceNodeIndex === 'number' ? node.sourceNodeIndex : fallbackOrdinal;
                const cacheKey = `${sIdx}:${nOrd}:${node.name || ''}`;

                this.inspectedNodeKey = key;
                this.inspectedNodeContext = context;
                this.inspectedNodeSourceIndex = sIdx;
                this.inspectedNodeOrdinal = fallbackOrdinal;
                this.inspectedNodeSummary = node;
                this.inspectedNodeError = '';

                const chooseBestTab = (detail) => {
                    const fmts = detail?.formats || {};
                    const current = this.inspectedNodeFormat || 'raw';
                    if (fmts[current]) return current;
                    for (const candidate of ['raw', 'clash', 'singbox', 'uri', 'surge']) {
                        if (fmts[candidate]) return candidate;
                    }
                    return 'raw';
                };

                // Zero-request path: build multi-format node source directly from cached previewData payload!
                if (node.nodePayload && typeof node.nodePayload === 'object') {
                    const localDetail = formatNodeDetailFromPayloadLocal(node, this.input || '');
                    if (!this.nodeSourceCache) this.nodeSourceCache = {};
                    this.nodeSourceCache[cacheKey] = localDetail;
                    this.inspectedNodeDetail = localDetail;
                    this.inspectedNodeFormat = chooseBestTab(localDetail);
                    this.inspectedNodeLoading = false;
                    return;
                }

                if (this.nodeSourceCache && this.nodeSourceCache[cacheKey]) {
                    const cached = this.nodeSourceCache[cacheKey];
                    this.inspectedNodeDetail = cached;
                    this.inspectedNodeFormat = chooseBestTab(cached);
                    this.inspectedNodeLoading = false;
                    return;
                }

                this.inspectedNodeLoading = true;
                this.inspectedNodeDetail = null;
                try {
                    const response = await fetch('/api/preview/node-source', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                            config: compactMixedInputWithLineMapLocal(this.input).compacted,
                            mode: this.clashMode,
                            ua: this.customUA,
                            sourceIndex: sIdx,
                            nodeName: node.name || '',
                            nodeOrdinal: nOrd
                        })
                    });
                    if (response.status === 401) {
                        this.notify('登录会话已过期，正在返回登录页…', 'error');
                        if (typeof window !== 'undefined' && window.location?.reload) {
                            setTimeout(() => window.location.reload(), 600);
                        }
                        return;
                    }
                    if (!response.ok) {
                        throw new Error(await response.text());
                    }
                    const detail = await response.json();
                    if (this.inspectedNodeKey !== key) return;
                    if (!this.nodeSourceCache) this.nodeSourceCache = {};
                    this.nodeSourceCache[cacheKey] = detail;
                    this.inspectedNodeDetail = detail;
                    this.inspectedNodeFormat = chooseBestTab(detail);
                } catch (error) {
                    if (this.inspectedNodeKey !== key) return;
                    this.inspectedNodeError = error?.message || '读取节点源码失败';
                } finally {
                    if (this.inspectedNodeKey === key) {
                        this.inspectedNodeLoading = false;
                    }
                }
            },

            getAvailableNodeFormatTabs() {
                const fmts = this.inspectedNodeDetail?.formats || {};
                const tabs = [];
                if (fmts.raw) {
                    tabs.push({ id: 'raw', label: this.inspectedNodeDetail?.rawFormatLabel || '原始源码' });
                }
                if (fmts.clash) {
                    tabs.push({ id: 'clash', label: 'Clash YAML' });
                }
                if (fmts.singbox) {
                    tabs.push({ id: 'singbox', label: 'Sing-Box JSON' });
                }
                if (fmts.uri) {
                    tabs.push({ id: 'uri', label: '分享链接 URI' });
                }
                if (fmts.surge) {
                    tabs.push({ id: 'surge', label: 'Surge' });
                }
                return tabs;
            },

            getActiveNodeSourceText() {
                const fmts = this.inspectedNodeDetail?.formats || {};
                return fmts[this.inspectedNodeFormat] || fmts.raw || fmts.clash || fmts.uri || fmts.singbox || '';
            },

            copyActiveNodeSource() {
                const text = this.getActiveNodeSourceText();
                if (!text || typeof navigator === 'undefined' || !navigator.clipboard?.writeText) return;
                const nodeTitle = this.inspectedNodeDetail?.name || this.inspectedNodeSummary?.name || '节点';
                navigator.clipboard.writeText(text).then(() => {
                    this.notify(`已复制节点「${nodeTitle}」的源码`, 'success');
                }).catch(() => {});
            },

            toggleInspectSource(src) {
                if (!src || !src.index) return;
                const nextIndex = this.inspectedSourceIndex === src.index ? 0 : src.index;
                this.inspectedSourceIndex = nextIndex;
                if (nextIndex !== 0) {
                    this.loadSourcePolicyDraft(src);
                } else if (this.inspectedNodeContext === 'source' && this.inspectedNodeSourceIndex === src.index) {
                    this.closeInspectedNode();
                }
            },

            openInspectSourceByIndex(sourceIdx) {
                const idx = Number(sourceIdx) || 0;
                if (!idx) return;
                const target = (this.previewData?.sources || []).find(s => s.index === idx);
                this.previewPanelCollapsed = false;
                this.inspectedSourceIndex = idx;
                if (target) {
                    this.loadSourcePolicyDraft(target);
                }
                this.scrollToOutput(`source-card-${idx}`);
            },

            hasActiveSourceDirectives(src) {
                if (!src || !src.directives || typeof src.directives !== 'object') return false;
                return Object.keys(src.directives).length > 0;
            },

            loadSourcePolicyDraft(src) {
                if (!src) {
                    this.sourcePolicyDraft = createEmptySourcePolicyDraft();
                    return;
                }
                const localParsed = parseLocalDirectivesForLine(this.input || '', src.startLine || 1);
                const dir = (src.directives && typeof src.directives === 'object') ? src.directives : {};
                this.sourcePolicyDraft = {
                    name: typeof dir.name === 'string' ? dir.name : localParsed.name,
                    ua: typeof dir.ua === 'string' ? dir.ua : localParsed.ua,
                    prefix: typeof dir.prefix === 'string' ? dir.prefix : localParsed.prefix,
                    suffix: typeof dir.suffix === 'string' ? dir.suffix : localParsed.suffix,
                    replace: typeof dir.replace === 'string' ? dir.replace : localParsed.replace,
                    rename: typeof dir.rename === 'string' ? dir.rename : localParsed.rename,
                    include: typeof dir.include === 'string' ? dir.include : localParsed.include,
                    exclude: typeof dir.exclude === 'string' ? dir.exclude : localParsed.exclude,
                    dialer: typeof dir.dialer === 'string' ? dir.dialer : localParsed.dialer,
                    dialerCopy: Boolean(dir.dialerCopy || localParsed.dialerCopy),
                    redirect: dir.redirect === 'follow' || localParsed.redirect,
                    passthrough: dir.passthrough === 'provider' || localParsed.passthrough,
                    expandProviders: Boolean(dir.expandProviders || localParsed.expandProviders)
                };
            },

            appendRenameToken(scope, token) {
                if (!token) return;
                if (scope === 'source') {
                    const cur = String(this.sourcePolicyDraft?.rename || '');
                    const sep = cur && !cur.endsWith(' ') && token !== '$DupIndex' && token !== '$DupIndex:2' ? ' ' : '';
                    this.sourcePolicyDraft.rename = `${cur}${sep}${token}`;
                } else {
                    const cur = String(this.nodeRename || '');
                    const sep = cur && !cur.endsWith(' ') && token !== '$DupIndex' && token !== '$DupIndex:2' ? ' ' : '';
                    this.nodeRename = `${cur}${sep}${token}`;
                }
            },

            getDialerCandidatesForSource(excludeSourceIdx = 0) {
                const out = [];
                const seen = new Set();
                const pushUnique = (val) => {
                    const trimmed = String(val || '').trim();
                    if (!trimmed || seen.has(trimmed)) return;
                    seen.add(trimmed);
                    out.push(trimmed);
                };
                if (this.clashMode === 'custom' || this.clashMode === 'standard') {
                    pushUnique('🚀 节点选择');
                    pushUnique('⚡ 自动选择');
                }
                for (const nd of (this.previewData?.nodes || [])) {
                    if (nd && !nd.excluded && !nd.isInfoHint && nd.sourceIndex !== excludeSourceIdx) {
                        pushUnique(nd.name);
                        if (out.length >= 64) break;
                    }
                }
                return out;
            },

            formatTrafficSummaryText(info) {
                if (!info || typeof info !== 'object') return '';
                const usedStr = formatByteSize(info.used || 0);
                if ((Number(info.total) || 0) > 0) {
                    const totalStr = formatByteSize(info.total);
                    const pct = Math.round(Math.min(100, Math.max(0, ((Number(info.used) || 0) / Number(info.total)) * 100)));
                    return `${usedStr} / ${totalStr} (${pct}%)`;
                }
                if (info.hasTraffic || (Number(info.used) || 0) > 0) {
                    return `已用 ${usedStr}`;
                }
                return '';
            },

            formatExpireBadgeText(info) {
                const exp = Number(info?.expire) || 0;
                if (exp <= 946684800) return '';
                const nowSec = Math.floor(Date.now() / 1000);
                const diffDays = Math.ceil((exp - nowSec) / 86400);
                const dateStr = formatDateKey(exp * 1000);
                if (diffDays < 0) return `已过期 (${dateStr})`;
                if (diffDays === 0) return '今日到期';
                if (diffDays <= 14) return `${diffDays} 天后到期`;
                return `${dateStr} 到期`;
            },

            getTrafficAlertLevel(info) {
                if (!info || typeof info !== 'object') return 'ok';
                const exp = Number(info.expire) || 0;
                const nowSec = Math.floor(Date.now() / 1000);
                const ratio = typeof info.usageRatio === 'number' ? info.usageRatio : 0;
                if ((exp > 946684800 && exp < nowSec) || ratio >= 0.95) return 'danger';
                if ((exp > 946684800 && (exp - nowSec) <= 7 * 86400) || ratio >= 0.85) return 'warn';
                return 'ok';
            },

            async applySourcePolicy(src, rerunCheck = true, clearHeaders = false) {
                if (!src || !src.startLine || this.isInputLocked()) return;
                const keepIdx = src.index;
                const prevDir = (src.directives && typeof src.directives === 'object') ? src.directives : {};
                const nextDraft = this.sourcePolicyDraft || createEmptySourcePolicyDraft();
                const fetchParamsChanged = src.kind === 'remote' && (
                    String(prevDir.ua || '').trim() !== String(nextDraft.ua || '').trim() ||
                    Boolean(prevDir.redirect === 'follow') !== Boolean(nextDraft.redirect) ||
                    Boolean(prevDir.passthrough === 'provider') !== Boolean(nextDraft.passthrough) ||
                    Boolean(prevDir.expandProviders) !== Boolean(nextDraft.expandProviders) ||
                    Boolean(clearHeaders && Array.isArray(prevDir.headerKeys) && prevDir.headerKeys.length > 0)
                );

                this.sourcePolicySaving = true;
                this.setEditorInputLocked(true, src.startLine, `正在应用来源 #${keepIdx} 策略并刷新体检，输入区已临时锁定…`);
                try {
                    const prevLineCount = (this.input || '').split('\n').length;
                    const updatedText = upsertLineDirectivesLocal(
                        this.input || '',
                        src.startLine,
                        nextDraft,
                        clearHeaders
                    );
                    const nextLineCount = updatedText.split('\n').length;
                    const lineDelta = nextLineCount - prevLineCount;

                    this._suppressPreviewClear = true;
                    this.input = updatedText;

                    // When ONLY naming/filtering/chaining directives (@name, @prefix, @suffix, @include, @exclude, @dialer) changed,
                    // recompute instantly in browser RAM with ZERO Cloudflare Worker requests!
                    if (!fetchParamsChanged && this._cachedPreviewBase && !this.previewStale) {
                        const targetCachedSrc = (this._cachedPreviewBase.sources || []).find(s => s.index === keepIdx);
                        if (targetCachedSrc && targetCachedSrc.canRecomputeTransformsLocally) {
                            const updatedDirectives = {};
                            if (nextDraft.name && nextDraft.name.trim()) updatedDirectives.name = nextDraft.name.trim();
                            if (nextDraft.ua && nextDraft.ua.trim()) updatedDirectives.ua = nextDraft.ua.trim();
                            if (nextDraft.replace && nextDraft.replace.trim()) updatedDirectives.replace = nextDraft.replace;
                            if (nextDraft.prefix) updatedDirectives.prefix = nextDraft.prefix;
                            if (nextDraft.suffix) updatedDirectives.suffix = nextDraft.suffix;
                            if (nextDraft.rename && nextDraft.rename.trim()) updatedDirectives.rename = nextDraft.rename.trim();
                            if (nextDraft.include && nextDraft.include.trim()) updatedDirectives.include = nextDraft.include.trim();
                            if (nextDraft.exclude && nextDraft.exclude.trim()) updatedDirectives.exclude = nextDraft.exclude.trim();
                            if (nextDraft.dialer && nextDraft.dialer.trim()) {
                                updatedDirectives.dialer = nextDraft.dialer.trim();
                                if (nextDraft.dialerCopy) updatedDirectives.dialerCopy = true;
                            }
                            if (nextDraft.redirect) updatedDirectives.redirect = 'follow';
                            if (nextDraft.passthrough) updatedDirectives.passthrough = 'provider';
                            if (nextDraft.expandProviders) updatedDirectives.expandProviders = true;
                            if (!clearHeaders && Array.isArray(prevDir.headerKeys) && prevDir.headerKeys.length > 0) {
                                updatedDirectives.headerKeys = prevDir.headerKeys;
                            }

                            if (lineDelta !== 0) {
                                for (const s of (this._cachedPreviewBase.sources || [])) {
                                    if (s.startLine >= src.startLine) {
                                        s.startLine = Math.max(1, s.startLine + lineDelta);
                                        s.endLine = Math.max(s.startLine, s.endLine + lineDelta);
                                    }
                                }
                            }
                            targetCachedSrc.directives = Object.keys(updatedDirectives).length > 0 ? updatedDirectives : null;
                            if (this.recomputePreviewFromCache()) {
                                const refreshedLocal = (this.previewData?.sources || []).find(s => s.index === keepIdx);
                                if (refreshedLocal) {
                                    this.inspectedSourceIndex = keepIdx;
                                    this.loadSourcePolicyDraft(refreshedLocal);
                                }
                                this.notify(`已基于本地缓存即时应用来源 #${keepIdx} 的策略（零云端请求消耗）`, 'success');
                                return;
                            }
                        }
                    }

                    if (rerunCheck) {
                        const expectedStartLine = Math.max(1, src.startLine + lineDelta);
                        await this.previewNodes(true);
                        const refreshed = (this.previewData?.sources || []).find(s => s.startLine === expectedStartLine)
                            || (this.previewData?.sources || []).find(s => s.index === keepIdx);
                        if (refreshed) {
                            this.inspectedSourceIndex = refreshed.index;
                            this.loadSourcePolicyDraft(refreshed);
                        }
                        this.notify(`已更新来源 #${refreshed?.index || keepIdx} 的单源独立策略并刷新体检`, 'success');
                    } else {
                        this.markPreviewStale();
                        this.notify(`已将单源独立策略写回来源 #${keepIdx}`, 'success');
                    }
                } finally {
                    this.sourcePolicySaving = false;
                    if (!this.previewLoading) {
                        this.setEditorInputLocked(false);
                    }
                }
            },

            async resetSourcePolicy(src) {
                if (!src || !src.startLine) return;
                this.sourcePolicyDraft = createEmptySourcePolicyDraft();
                await this.applySourcePolicy(src, true, true);
            },

            getSourceNodes(src) {
                if (!src) return [];
                if (Array.isArray(src.nodes) && src.nodes.length > 0) {
                    return src.nodes;
                }
                const list = this.previewData?.nodes || [];
                return list.filter(n => n.sourceIndex === src.index);
            },

            getSourceRawLines(src) {
                if (!src || !this.input) return [];
                const rawLines = String(this.input).split(/\r?\n/);
                const start = Math.max(1, Number(src.startLine) || 1);
                const end = Math.min(rawLines.length, Math.max(start, Number(src.endLine) || start));
                const out = [];
                for (let ln = start; ln <= end; ln++) {
                    out.push({
                        lineNumber: ln,
                        content: rawLines[ln - 1] ?? ''
                    });
                }
                return out;
            },

            getSourceRawText(src) {
                return this.getSourceRawLines(src).map(item => item.content).join('\n');
            },

            copySourceRawText(src) {
                const text = this.getSourceRawText(src);
                if (!text || typeof navigator === 'undefined' || !navigator.clipboard?.writeText) return;
                navigator.clipboard.writeText(text).then(() => {
                    this.notify(`已复制来源 #${src.index} 原始源码（共 ${this.getSourceRawLines(src).length} 行）`, 'success');
                }).catch(() => {});
            },

            getSourceSnippet(src) {
                if (!src || !this.input) return '';
                const strippedLines = stripCommentsPreservingLines(this.input).split(/\r?\n/);
                const rawLines = this.input.split(/\r?\n/);
                const lineIdx = (src.startLine || 1) - 1;
                const rawLine = (strippedLines[lineIdx] || rawLines[lineIdx] || '').trim();
                if (!rawLine) return `第 ${src.startLine} 行`;
                if (src.kind === 'remote') {
                    try {
                        const u = new URL(rawLine);
                        const shortPath = u.pathname.length > 20 ? `${u.pathname.slice(0, 20)}…` : u.pathname;
                        return `${u.hostname}${shortPath}`;
                    } catch {
                        return rawLine.slice(0, 36);
                    }
                }
                const hashIdx = rawLine.indexOf('#');
                if (src.kind === 'uri' && hashIdx > 0 && hashIdx < rawLine.length - 1) {
                    try {
                        return decodeURIComponent(rawLine.slice(hashIdx + 1).trim());
                    } catch {
                        return rawLine.slice(hashIdx + 1).trim();
                    }
                }
                const eqIdx = rawLine.indexOf('=');
                if (src.kind === 'surgeLine' && eqIdx > 0) {
                    return rawLine.slice(0, eqIdx).trim();
                }
                return rawLine.length > 36 ? `${rawLine.slice(0, 36)}…` : rawLine;
            },

            getRemovableProblemSources(includeInfoOnly = true) {
                const list = this.previewData?.sources || [];
                return list.filter(s => s.status === 'failed' || (includeInfoOnly && s.status === 'info_only'));
            },

            toggleQuickNodeSearch(keyword) {
                const kw = String(keyword || '').trim();
                if (!kw) return;
                this.showPreviewNodesTable = true;
                if (String(this.nodeSearchQuery || '').trim().toLowerCase() === kw.toLowerCase()) {
                    this.nodeSearchQuery = '';
                } else {
                    this.nodeSearchQuery = kw;
                }
            },

            isQuickNodeSearchActive(keyword) {
                const kw = String(keyword || '').trim().toLowerCase();
                return Boolean(kw && String(this.nodeSearchQuery || '').trim().toLowerCase() === kw);
            },

            clearNodeListFilters() {
                this.nodeSearchQuery = '';
                this.selectedSourceFilter = 0;
            },

            getFilteredPreviewNodes() {
                const list = this.previewData?.nodes || [];
                const q = (this.nodeSearchQuery || '').trim().toLowerCase();
                const srcFilter = Number(this.selectedSourceFilter) || 0;
                return list.filter(node => {
                    if (srcFilter > 0 && node.sourceIndex !== srcFilter) return false;
                    if (!q) return true;
                    return (
                        (node.name || '').toLowerCase().includes(q) ||
                        (node.protocol || '').toLowerCase().includes(q) ||
                        (node.region || '').toLowerCase().includes(q) ||
                        (node.transport || '').toLowerCase().includes(q) ||
                        (node.security || '').toLowerCase().includes(q) ||
                        (node.sourceIndex ? `#${node.sourceIndex}` === q : false)
                    );
                });
            },

            removeLineRanges(ranges, successMessage, preserveTableState = false) {
                if (this.isInputLocked()) return;
                if (!Array.isArray(ranges) || ranges.length === 0 || !this.input) return;
                const lines = this.input.split(/\r?\n/);
                const dropSet = new Set();
                for (const r of ranges) {
                    const start = Math.max(1, Number(r.startLine) || 0);
                    const end = Math.min(lines.length, Number(r.endLine) || start);
                    if (!start || end < start) continue;
                    for (let ln = start; ln <= end; ln++) dropSet.add(ln);
                }
                if (dropSet.size === 0) return;

                // Map old 1-based line numbers -> new 1-based line numbers after deletion (0 if dropped)
                const oldToNewLine = new Array(lines.length + 1).fill(0);
                let keptLineCounter = 0;
                const nextLines = [];
                for (let idx = 0; idx < lines.length; idx++) {
                    const ln = idx + 1;
                    if (!dropSet.has(ln)) {
                        keptLineCounter += 1;
                        oldToNewLine[ln] = keptLineCounter;
                        nextLines.push(lines[idx]);
                    }
                }
                const nextInput = nextLines.join('\n').trim();
                const collapsedFurther = nextInput.includes('\n\n\n');

                this._suppressPreviewClear = true;
                this.input = nextInput.replace(/\n{3,}/g, '\n\n');
                this.selectedSourceFilter = 0;
                this.inspectedSourceIndex = 0;
                this.closeInspectedNode();

                if (!this.input) {
                    this._cachedPreviewBase = null;
                    if (this.previewData) {
                        this.previewData = {
                            ...this.previewData,
                            nodeCount: 0,
                            sources: [],
                            nodes: [],
                            protocolCounts: {},
                            regionCounts: {},
                            warnings: ['输入源已全部移除，当前无剩余有效节点。']
                        };
                        this.previewStale = false;
                    }
                    this.nodeDelayMap = {};
                    this.notify(successMessage || `已精准移除 ${dropSet.size} 行失效配置`, 'success');
                    return;
                }

                // Update cached preview base locally (0 Worker requests!) when line mapping is exact
                if (!collapsedFurther && this._cachedPreviewBase && !this.previewStale) {
                    const nextCachedSources = [];
                    for (const src of (this._cachedPreviewBase.sources || [])) {
                        const newStart = oldToNewLine[src.startLine] || 0;
                        const newEnd = oldToNewLine[src.endLine] || newStart;
                        if (!newStart) continue;
                        const newIdx = nextCachedSources.length + 1;
                        nextCachedSources.push({
                            ...src,
                            index: newIdx,
                            startLine: newStart,
                            endLine: Math.max(newStart, newEnd),
                            baseNodes: (src.baseNodes || []).map(nd => ({
                                ...nd,
                                sourceIndex: newIdx,
                                startLine: newStart,
                                endLine: Math.max(newStart, newEnd)
                            }))
                        });
                    }
                    this._cachedPreviewBase = {
                        ...this._cachedPreviewBase,
                        sources: nextCachedSources
                    };
                    if (this.recomputePreviewFromCache()) {
                        this.notify(successMessage || `已精准移除 ${dropSet.size} 行配置（本地缓存已即时更新）`, 'success');
                        return;
                    }
                }

                this.notify(successMessage || `已精准移除 ${dropSet.size} 行失效配置`, 'success');
                if (this.input && typeof fetch === 'function') {
                    Promise.resolve().then(() => this.previewNodes(preserveTableState));
                }
            },

            removeProblemSources(includeInfoOnly = true) {
                const targets = this.getRemovableProblemSources(includeInfoOnly);
                if (!targets.length) return;
                this.removeLineRanges(
                    targets.map(s => ({ startLine: s.startLine, endLine: s.endLine })),
                    `已一键剔除 ${targets.length} 个失效/到期输入源，可重新转换并更新固定短链`
                );
            },

            jumpToSourceLine(src) {
                if (!src || !src.startLine) return;
                const endLine = src.endLine || src.startLine;
                if (typeof window !== 'undefined' && window.SubSinkerEditor && window.SubSinkerEditor.has('input')) {
                    window.SubSinkerEditor.jumpToLine('input', src.startLine, endLine);
                    return;
                }
                if (typeof document !== 'undefined') {
                    const el = document.getElementById('input');
                    if (el) el.focus();
                }
            },

            removeSingleSource(src) {
                if (!src || !src.startLine) return;
                const label = this.getSourceSnippet(src) || `来源 #${src.index}`;
                this.removeLineRanges(
                    [{ startLine: src.startLine, endLine: src.endLine }],
                    `已从输入源移除「${label}」`
                );
            },

            async replaceSourceWithRedirectUrl(src) {
                if (this.isInputLocked()) return false;
                if (!src || !src.startLine || !src.redirectUrl || !this.input) return false;
                const nextUrl = String(src.redirectUrl).trim();
                if (!nextUrl) return false;

                const rawLines = String(this.input).split('\n');
                const idx = Math.max(0, Math.min(rawLines.length - 1, (Number(src.startLine) || 1) - 1));
                const origFullLine = rawLines[idx] ?? '';
                const hasCr = origFullLine.endsWith('\r');
                const eol = hasCr ? '\r' : '';

                const { lines } = scanLinesWithComments(this.input, { mode: 'mixed' });
                const targetMeta = lines[idx] || { tokens: [] };
                const codeTokens = targetMeta.tokens.filter(t => t.type === 'code');
                const commentTokens = targetMeta.tokens.filter(t => t.type === 'comment');
                const inlineDirTokens = extractDirectiveTokensFromCommentsLocal(commentTokens);
                const proseRemarks = commentTokens
                    .map(t => stripRecognizedDirectivesLocal(t.text))
                    .filter(Boolean);

                const origCode = codeTokens.map(t => t.text).join('').trim() || origFullLine.replace(/\r$/, '').trim();
                const archiveComment = proseRemarks.length > 0
                    ? `# [已替换 3xx 旧地址] ${origCode} ${proseRemarks.join(' ')}`
                    : `# [已替换 3xx 旧地址] ${origCode}`;
                const replacementActiveLine = inlineDirTokens.length > 0
                    ? `${nextUrl} # ${inlineDirTokens.join(' ')}`
                    : nextUrl;

                rawLines.splice(idx, 1, `${archiveComment}${eol}`, `${replacementActiveLine}${eol}`);
                const keepIdx = src.index;
                this.input = rawLines.join('\n');

                if (typeof fetch === 'function') {
                    const expectedStartLine = idx + 2;
                    await this.previewNodes(true);
                    const refreshed = (this.previewData?.sources || []).find(s => s.startLine === expectedStartLine)
                        || (this.previewData?.sources || []).find(s => s.index === keepIdx);
                    if (refreshed && (this.inspectedSourceIndex === keepIdx || this.inspectedSourceIndex > 0)) {
                        this.inspectedSourceIndex = refreshed.index;
                        this.loadSourcePolicyDraft(refreshed);
                    }
                }
                this.notify(`已将来源 #${keepIdx} 替换为跳转新地址（原地址已自动注释保留）`, 'success');
                return true;
            },

            async enableSourceRedirectFollow(src) {
                if (!src || !src.startLine) return false;
                this.loadSourcePolicyDraft(src);
                this.sourcePolicyDraft.redirect = true;
                await this.applySourcePolicy(src, true);
                return true;
            },

            removeSingleNode(node) {
                if (!node) return;
                if (node.removableSingle && node.startLine) {
                    this.removeLineRanges(
                        [{ startLine: node.startLine, endLine: node.endLine }],
                        `已移除手工节点「${node.name}」`,
                        true
                    );
                } else if (node.sourceIndex) {
                    this.selectedSourceFilter = node.sourceIndex;
                    this.notify(`该节点来自输入源 #${node.sourceIndex}（远程订阅/节点块），可在上方按源整条移除，或由客户端测速自动剔除`, 'info');
                }
            },

            getClientSchemePrefix(fieldKey, variant = '') {
                if (fieldKey === 'clash' || fieldKey === 'clashLegacy') {
                    if (variant === 'mihomo') return 'mihomo://install-config?url=';
                    if (variant === 'flclash') return 'flclash://install-config?url=';
                    return 'clash://install-config?url=';
                }
                if (fieldKey === 'singbox') return 'sing-box://import-remote-profile?url=';
                if (fieldKey === 'surge') return 'surge:///install-config?url=';
                if (fieldKey === 'loon') return 'loon:' + '//import?nodelist=';
                return '';
            },

            async ensureBestLinkForField(fieldKey) {
                if (this.shortenedLinks && this.shortenedLinks[fieldKey]) {
                    return this.shortenedLinks[fieldKey];
                }
                const rawUrl = this.generatedLinks ? this.generatedLinks[fieldKey] : '';
                if (!rawUrl) return '';
                if (!this.shortenedLinks && !this.shortening) {
                    const result = await this.shortenLinks(true);
                    if (result && !result.ok) {
                        if (result.status !== 503 && result.status !== 501) {
                            return '';
                        }
                    }
                }
                return (this.shortenedLinks && this.shortenedLinks[fieldKey]) || rawUrl;
            },

            async importToClient(fieldKey, variant = '') {
                const targetUrl = await this.ensureBestLinkForField(fieldKey);
                if (!targetUrl) return;
                const schemePrefix = this.getClientSchemePrefix(fieldKey, variant);
                if (!schemePrefix) return;
                const profileName = this.getReadableProfileName();
                const nameParam = fieldKey === 'clash' ? `&name=${encodeURIComponent(profileName)}` : '';
                const deepLink = `${schemePrefix}${encodeURIComponent(targetUrl)}${nameParam}`;
                if (typeof window !== 'undefined' && window.location) {
                    window.location.href = deepLink;
                }
                this.notify('正在唤起本地客户端导入订阅…', 'success');
            },

            renderQrPayloadSvg(payload) {
                if (!payload) return '';
                return buildOfflineQrSvg(payload);
            },

            updateQrModalMode(mode) {
                this.qrModalMode = mode;
                const baseUrl = this.qrModalBaseUrl;
                if (!baseUrl) return;
                if (this.qrModalIsSingleNode) {
                    this.qrModalUrl = baseUrl;
                    this.qrSvgHtml = this.renderQrPayloadSvg(baseUrl);
                    return;
                }
                let finalPayload = baseUrl;
                if (mode !== 'raw') {
                    const prefix = this.getClientSchemePrefix(this.qrModalFieldKey, mode === 'scheme' ? '' : mode);
                    if (prefix) {
                        const profileName = this.getReadableProfileName();
                        const nameParam = this.qrModalFieldKey === 'clash' ? `&name=${encodeURIComponent(profileName)}` : '';
                        finalPayload = `${prefix}${encodeURIComponent(baseUrl)}${nameParam}`;
                    }
                }
                this.qrModalUrl = finalPayload;
                this.qrSvgHtml = this.renderQrPayloadSvg(finalPayload);
            },

            async openQrModal(title, urlOrFieldKey, explicitFieldKey = '') {
                const isKey = Boolean(this.generatedLinks && this.generatedLinks[urlOrFieldKey]);
                const fieldKey = explicitFieldKey || (isKey ? urlOrFieldKey : 'clash');
                const baseUrl = isKey ? await this.ensureBestLinkForField(fieldKey) : urlOrFieldKey;
                if (!baseUrl) return;
                this.qrModalIsSingleNode = false;
                this.qrModalNodeList = [];
                this.qrModalNodeIndex = 0;
                this.qrModalNodeMeta = '';
                this.qrModalTitle = title;
                this.qrModalFieldKey = fieldKey;
                this.qrModalBaseUrl = baseUrl;
                this.qrModalOpen = true;
                this.updateQrModalMode('raw');
            },

            selectQrModalNodeItem(index = 0) {
                const list = Array.isArray(this.qrModalNodeList) ? this.qrModalNodeList : [];
                if (!list.length) return;
                const safeIdx = ((Number(index) || 0) % list.length + list.length) % list.length;
                const item = list[safeIdx];
                this.qrModalNodeIndex = safeIdx;
                this.qrModalIsSingleNode = true;
                this.qrModalTitle = item.title || '单节点分享';
                this.qrModalNodeMeta = item.meta || '';
                this.qrModalFieldKey = 'node';
                this.qrModalBaseUrl = item.uri;
                this.qrModalMode = 'raw';
                this.qrModalUrl = item.uri;
                this.qrSvgHtml = this.renderQrPayloadSvg(item.uri);
                this.qrModalOpen = true;
            },

            stepQrModalNode(delta = 1) {
                this.selectQrModalNodeItem((Number(this.qrModalNodeIndex) || 0) + (Number(delta) || 0));
            },

            parseShareUriQrItem(rawUri, fallbackLabel = '') {
                const uri = String(rawUri || '').trim();
                const m = uri.match(URI_SCHEME_PREFIX_RE);
                const scheme = m ? m[1].toLowerCase() : '';
                const protoMap = {
                    vless: 'VLESS', vmess: 'VMess', hy2: 'Hysteria2', hysteria2: 'Hysteria2',
                    hysteria: 'Hysteria', trojan: 'Trojan', ss: 'SS', ssr: 'SSR',
                    tuic: 'TUIC', anytls: 'AnyTLS', socks5: 'SOCKS5', socks: 'SOCKS5',
                    wireguard: 'WireGuard', wg: 'WireGuard'
                };
                const protocol = protoMap[scheme] || (scheme ? scheme.toUpperCase() : 'PROXY');
                let title = '';
                if (scheme === 'vmess' && m) {
                    try {
                        const b64 = uri.slice(m[0].length).split('#')[0].replace(/-/g, '+').replace(/_/g, '/');
                        const pad = b64.length % 4 ? '='.repeat(4 - (b64.length % 4)) : '';
                        const jsonStr = decodeURIComponent(escape(atob(b64 + pad)));
                        const obj = JSON.parse(jsonStr);
                        if (obj && obj.ps) title = String(obj.ps).trim();
                    } catch {}
                }
                if (!title) {
                    const hashIdx = uri.indexOf('#');
                    if (hashIdx > 0 && hashIdx < uri.length - 1) {
                        const frag = uri.slice(hashIdx + 1).trim();
                        try { title = decodeURIComponent(frag); } catch { title = frag; }
                    }
                }
                if (!title && scheme === 'ssr' && m) {
                    try {
                        const b64 = uri.slice(m[0].length).split('#')[0].replace(/-/g, '+').replace(/_/g, '/');
                        const pad = b64.length % 4 ? '='.repeat(4 - (b64.length % 4)) : '';
                        const decoded = atob(b64 + pad);
                        const remMatch = decoded.match(/[?&]remarks=([A-Za-z0-9+/_=-]+)/);
                        if (remMatch) {
                            const rb = remMatch[1].replace(/-/g, '+').replace(/_/g, '/');
                            const rpad = rb.length % 4 ? '='.repeat(4 - (rb.length % 4)) : '';
                            title = decodeURIComponent(escape(atob(rb + rpad))).trim();
                        }
                    } catch {}
                }
                if (!title) {
                    title = fallbackLabel || `${protocol} 节点`;
                }
                const country = parseCountryLocal(title);
                const region = country ? `${country.emoji} ${country.code}` : '';
                return {
                    title,
                    meta: [protocol, region].filter(Boolean).join(' · '),
                    uri
                };
            },

            async openEditorSourceQrModal(detail = {}) {
                if (this.isInputLocked() || !this.input || !this.input.trim()) return false;
                const rawLines = String(this.input).split(/\r?\n/);
                const anchorLine = Math.max(1, Math.min(rawLines.length, Number(detail.startLine) || 1));
                const sliceStart = Math.max(1, Math.min(anchorLine, Number(detail.directiveStartLine) || anchorLine));
                const sliceEnd = Math.min(rawLines.length, Math.max(anchorLine, Number(detail.endLine) || anchorLine));
                const slicedText = rawLines.slice(sliceStart - 1, sliceEnd).join('\n');
                const { compacted: cleanSlice } = compactMixedInputWithLineMapLocal(slicedText);
                if (!cleanSlice) {
                    this.notify('该行当前无有效订阅或节点内容', 'error');
                    return false;
                }
                const activeLines = cleanSlice
                    .split(/\r?\n/)
                    .map(l => l.trim())
                    .filter(l => l && !l.startsWith('#'));
                const firstMatch = activeLines.length === 1 ? activeLines[0].match(URI_SCHEME_PREFIX_RE) : null;
                const firstScheme = firstMatch ? firstMatch[1].toLowerCase() : '';
                const isRemote = detail.kind === 'remote' || firstScheme === 'http' || firstScheme === 'https';
                const localDir = parseLocalDirectivesForLine(this.input, anchorLine);

                if (isRemote && activeLines[0]) {
                    const remoteUrl = activeLines[0];
                    let title = (localDir.name || '').trim();
                    if (!title) {
                        try { title = new URL(remoteUrl).hostname; } catch { title = `第 ${anchorLine} 行订阅源`; }
                    }
                    await this.openQrModal(title, remoteUrl, 'clash');
                    return true;
                }

                let uris = [];
                if (typeof window !== 'undefined' && window.SubSinkerConverter && typeof window.SubSinkerConverter.convert === 'function') {
                    try {
                        const conv = await window.SubSinkerConverter.convert(cleanSlice, {
                            targetFormat: 'uri',
                            dedupe: false,
                            filterInfoNodes: false
                        });
                        if (conv && typeof conv.output === 'string') {
                            uris = conv.output
                                .split(/\r?\n/)
                                .map(s => s.trim())
                                .filter(s => {
                                    const sm = s.match(URI_SCHEME_PREFIX_RE);
                                    return Boolean(sm && sm[1].toLowerCase() !== 'http' && sm[1].toLowerCase() !== 'https');
                                });
                        }
                    } catch {}
                }

                if (uris.length === 0) {
                    const cachedSources = this._cachedPreviewBase?.sources || this.previewData?.sources || [];
                    const hitSrc = cachedSources.find(s => Number(s.startLine) >= sliceStart && Number(s.startLine) <= sliceEnd);
                    const srcNodes = hitSrc ? (hitSrc.baseNodes || hitSrc.nodes || []) : [];
                    uris = srcNodes.map(n => n?.nodePayload?.shareUri || '').filter(Boolean);
                }

                if (uris.length === 0) {
                    for (const line of activeLines) {
                        const sm = line.match(URI_SCHEME_PREFIX_RE);
                        if (sm && sm[1].toLowerCase() !== 'http' && sm[1].toLowerCase() !== 'https') {
                            uris.push(line);
                        } else if (/^[A-Za-z0-9+/_-]{20,}={0,2}$/.test(line) && !line.includes(':')) {
                            try {
                                const norm = line.replace(/-/g, '+').replace(/_/g, '/');
                                const pad = norm.length % 4 ? '='.repeat(4 - (norm.length % 4)) : '';
                                const decoded = atob(norm + pad);
                                for (const sub of decoded.split(/\r?\n/)) {
                                    const trimmedSub = sub.trim();
                                    const subM = trimmedSub.match(URI_SCHEME_PREFIX_RE);
                                    if (subM && subM[1].toLowerCase() !== 'http' && subM[1].toLowerCase() !== 'https') {
                                        uris.push(trimmedSub);
                                    }
                                }
                            } catch {}
                        }
                    }
                    if (uris.length > 0 && (localDir.prefix || localDir.suffix || localDir.replace || localDir.rename)) {
                        const parsedBase = uris.map(u => this.parseShareUriQrItem(u));
                        const { names } = computeNamedListLocal(
                            parsedBase.map(it => ({ currentName: it.title, origName: it.title, protocol: it.meta.split(' · ')[0] || '' })),
                            {
                                replace: localDir.replace,
                                prefix: localDir.prefix,
                                suffix: localDir.suffix,
                                rename: localDir.rename,
                                sourceName: localDir.name || `#${detail.index || 1}`
                            }
                        );
                        uris = uris.map((u, idx) => (names[idx] ? renameShareUriFragmentLocal(u, names[idx]) : u));
                    }
                }

                if (uris.length === 0) {
                    this.notify('该行配置暂无通用扫码 URI 标准，可点击左侧「体检」查看多格式源码', 'info');
                    return false;
                }

                const items = uris.map((u, idx) =>
                    this.parseShareUriQrItem(u, `第 ${anchorLine} 行节点${uris.length > 1 ? (' #' + (idx + 1)) : ''}`)
                );
                this.qrModalNodeList = items;
                this.selectQrModalNodeItem(0);
                return true;
            },

            async openSingleNodeQrModal(node, fallbackOrdinal = -1) {
                if (!node) return;
                let shareUri = node?.nodePayload?.shareUri || '';
                const sIdx = Number(node.sourceIndex) || 0;
                const nOrd = typeof node.sourceNodeIndex === 'number' ? node.sourceNodeIndex : fallbackOrdinal;
                const cacheKey = `${sIdx}:${nOrd}:${node.name || ''}`;

                if (!shareUri && this.nodeSourceCache && this.nodeSourceCache[cacheKey]) {
                    shareUri = this.nodeSourceCache[cacheKey]?.formats?.uri || '';
                }

                // Fallback to single on-demand fetch ONLY if previewData was loaded without nodePayload
                if (!shareUri && !node?.nodePayload && typeof fetch === 'function') {
                    try {
                        const res = await fetch('/api/preview/node-source', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({
                                config: compactMixedInputWithLineMapLocal(this.input).compacted,
                                mode: this.clashMode,
                                ua: this.customUA,
                                sourceIndex: sIdx,
                                nodeName: node.name || '',
                                nodeOrdinal: nOrd
                            })
                        });
                        if (res.ok) {
                            const detail = await res.json();
                            if (!this.nodeSourceCache) this.nodeSourceCache = {};
                            this.nodeSourceCache[cacheKey] = detail;
                            shareUri = detail?.formats?.uri || '';
                        }
                    } catch {
                        // Handled below
                    }
                }

                if (!shareUri) {
                    this.notify(`该节点协议（${node.protocol || '当前协议'}）暂无通用扫码 URI 标准，已为您展开节点源码复制使用`, 'info');
                    await this.toggleInspectNode(node, sIdx && this.inspectedSourceIndex === sIdx ? 'source' : 'global', fallbackOrdinal);
                    return;
                }

                const meta = [
                    node.protocol || '',
                    (node.security && node.security !== 'NONE') ? node.security : '',
                    node.region || ''
                ].filter(Boolean).join(' · ');
                this.qrModalNodeList = [{ title: node.name || '单节点分享', meta, uri: shareUri }];
                this.selectQrModalNodeItem(0);
            },

            downloadQrSvg() {
                if (!this.qrSvgHtml) return;
                const blob = new Blob([this.qrSvgHtml], { type: 'image/svg+xml;charset=utf-8' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                const safeSlug = this.qrModalIsSingleNode
                    ? `node-${String(this.qrModalTitle || 'share').replace(/[^\w\u4e00-\u9fa5-]+/g, '-').slice(0, 24)}`
                    : (this.qrModalFieldKey || 'sub');
                a.download = `subsinker-${safeSlug}-qr.svg`;
                document.body.appendChild(a);
                a.click();
                document.body.removeChild(a);
                setTimeout(() => URL.revokeObjectURL(url), 500);
                this.notify('已下载二维码 SVG', 'success');
            },

            getLocalClashHeaders() {
                const headers = { 'Content-Type': 'application/json' };
                const secret = (this.localClashSecret || '').trim();
                if (secret) headers.Authorization = `Bearer ${secret}`;
                return headers;
            },

            getNormalizedClashApiBase() {
                let raw = (this.localClashApiUrl || 'http://127.0.0.1:9090').trim().replace(/\/+$/, '');
                if (!/^https?:\/\//i.test(raw)) raw = `http://${raw}`;
                this.localClashApiUrl = raw;
                if (typeof localStorage !== 'undefined' && localStorage.setItem) {
                    localStorage.setItem('subsinkerLocalClashApi', raw);
                    localStorage.setItem('subsinkerLocalClashSecret', this.localClashSecret || '');
                }
                return raw;
            },

            async connectLocalClash() {
                this.localClashConnecting = true;
                const base = this.getNormalizedClashApiBase();
                const headers = this.getLocalClashHeaders();
                try {
                    const verRes = await fetch(`${base}/version`, { headers });
                    if (!verRes.ok) {
                        throw new Error(`HTTP ${verRes.status}${verRes.status === 401 ? '（Secret 密钥不匹配）' : ''}`);
                    }
                    const verData = await verRes.json();
                    const cfgRes = await fetch(`${base}/configs`, { headers });
                    const cfgData = cfgRes.ok ? await cfgRes.json() : {};
                    this.localClashConnected = true;
                    this.localClashMode = String(cfgData.mode || 'rule');
                    this.localClashStatusText = `${verData.meta ? 'Mihomo' : 'Clash'} ${verData.version || ''} · 模式: ${this.localClashMode} · 端口: ${cfgData['mixed-port'] || '-'}`;
                    this.notify('已成功连接本地 Clash 控制接口', 'success');
                } catch (error) {
                    this.localClashConnected = false;
                    this.localClashStatusText = `连接失败：${error?.message || '请确认客户端已开启外部控制端口 (如 127.0.0.1:9090)'}`;
                    this.notify(this.localClashStatusText, 'error');
                } finally {
                    this.localClashConnecting = false;
                }
            },

            async pushConfigToLocalClash() {
                if (!this.input || !this.input.trim()) {
                    this.notify('请先输入订阅或节点', 'error');
                    return;
                }
                this.localClashPushing = true;
                try {
                    let yamlPayload = '';
                    const cachedNodes = (this.previewData?.nodes || []).filter(n => !n?.excluded);
                    const canAssembleInlineLocally = (this.clashMode === 'inline' || this.clashMode === 'smart')
                        && this.previewData
                        && !this.previewStale
                        && !this.previewData.isScopedPreview
                        && cachedNodes.length > 0
                        && Number(this.previewData.nodeCount) === cachedNodes.length
                        && cachedNodes.every(n => n?.nodePayload?.clashObj)
                        && typeof window !== 'undefined'
                        && window.jsyaml?.dump;

                    if (canAssembleInlineLocally) {
                        const clashProxies = cachedNodes.map(n => ({ ...n.nodePayload.clashObj, name: n.name }));
                        const inlineCfg = {
                            mode: 'rule',
                            proxies: clashProxies,
                            'proxy-groups': [{
                                name: '🚀 全部节点',
                                type: 'select',
                                proxies: [...clashProxies.map(p => p.name), 'DIRECT']
                            }],
                            rules: ['MATCH,🚀 全部节点']
                        };
                        yamlPayload = '# 纯净内联节点池（由浏览器本地体检缓存直推，零 Worker 请求消耗）\n'
                            + window.jsyaml.dump(inlineCfg, { noRefs: true, lineWidth: -1 });
                    } else {
                        if (!this.generatedLinks) {
                            await this.submitForm();
                        }
                        const clashUrl = this.generatedLinks?.clash;
                        if (!clashUrl) throw new Error('未能生成 Clash 订阅地址');
                        const yamlRes = await fetch(clashUrl);
                        if (!yamlRes.ok) throw new Error(`拉取聚合 YAML 失败 (HTTP ${yamlRes.status})`);
                        yamlPayload = await yamlRes.text();
                    }

                    const base = this.getNormalizedClashApiBase();
                    const pushRes = await fetch(`${base}/configs?force=true`, {
                        method: 'PUT',
                        headers: this.getLocalClashHeaders(),
                        body: JSON.stringify({ payload: yamlPayload })
                    });
                    if (!pushRes.ok) throw new Error(`内核拒绝加载 (HTTP ${pushRes.status})`);
                    this.localClashConnected = true;
                    this.notify('已将聚合配置直接推送至本地 Clash 内核热加载生效！', 'success');
                    await this.connectLocalClash();
                } catch (error) {
                    this.notify(`推送失败：${error?.message || '请检查本地 Clash 外部控制设置'}`, 'error');
                } finally {
                    this.localClashPushing = false;
                }
            },

            async probeNodesViaLocalClash() {
                if (!this.previewData?.nodes?.length) {
                    await this.previewNodes(true);
                }
                const nodes = (this.previewData?.nodes || []).filter(n => !n?.excluded);
                if (!nodes.length) return;
                this.localClashProbing = true;
                this.previewPanelCollapsed = false;
                this.showPreviewNodesTable = true;
                const base = this.getNormalizedClashApiBase();
                const headers = this.getLocalClashHeaders();
                try {
                    const prxRes = await fetch(`${base}/proxies`, { headers });
                    if (!prxRes.ok) throw new Error(`无法读取本地 Clash 节点池 (HTTP ${prxRes.status})`);
                    const prxData = await prxRes.json();
                    const loadedMap = prxData?.proxies || {};
                    const nextDelays = { ...this.nodeDelayMap };
                    let missingInClient = 0;
                    const targets = nodes.filter(n => {
                        if (!n.isInfoHint && loadedMap[n.name]) return true;
                        if (!n.isInfoHint) missingInClient++;
                        return false;
                    });
                    if (targets.length === 0) {
                        this.previewClashConfigOpen = true;
                        throw new Error('本地 Clash 尚未加载当前节点池，请先点击当前面板中的「直推本地内核热加载」或导入 Clash 订阅后再测活');
                    }
                    this.outputTab = 'preview';
                    const testUrl = encodeURIComponent('https://www.gstatic.com/generate_204');
                    for (let i = 0; i < targets.length; i += 5) {
                        const batch = targets.slice(i, i + 5);
                        await Promise.all(batch.map(async (nd) => {
                            nextDelays[nd.name] = 'testing';
                            this.nodeDelayMap = { ...nextDelays };
                            try {
                                const r = await fetch(`${base}/proxies/${encodeURIComponent(nd.name)}/delay?url=${testUrl}&timeout=4000`, { headers });
                                if (!r.ok) {
                                    nextDelays[nd.name] = -1;
                                } else {
                                    const d = await r.json();
                                    nextDelays[nd.name] = typeof d.delay === 'number' && d.delay > 0 ? d.delay : -1;
                                }
                            } catch {
                                nextDelays[nd.name] = -1;
                            }
                            this.nodeDelayMap = { ...nextDelays };
                        }));
                    }
                    this.localClashConnected = true;
                    const deadCount = Object.values(nextDelays).filter(v => v === -1).length;
                    const msg = `本机 Clash 实测完成：${targets.length - deadCount} 个连通，${deadCount} 个超时不通` +
                        (missingInClient > 0 ? `（另有 ${missingInClient} 个新节点尚未导入客户端）` : '');
                    this.notify(msg, deadCount > 0 ? 'info' : 'success');
                } catch (error) {
                    this.notify(error?.message || '连接本地 Clash 测活失败', 'error');
                } finally {
                    this.localClashProbing = false;
                }
            },

            getActiveExcludeRules() {
                if (!this.excludeNodes || !this.excludeNodes.trim()) return [];
                const strippedLines = stripCommentsPreservingLines(this.excludeNodes, { mode: 'exclude' }).split(/\r?\n/);
                const seen = new Set();
                const out = [];
                for (const line of strippedLines) {
                    const rawRule = line.trim();
                    if (!rawRule || seen.has(rawRule)) continue;
                    seen.add(rawRule);
                    const isExact = rawRule.toLowerCase().startsWith('exact:');
                    const label = isExact ? rawRule.slice(6).trim() : `规则: ${rawRule}`;
                    if (!label) continue;
                    out.push({ rawRule, label, isExact });
                }
                return out;
            },

            isNodeExcluded(nodeName) {
                const nm = String(nodeName || '').trim();
                if (!nm || !this.excludeNodes || !this.excludeNodes.trim()) return false;
                const matchers = buildExcludeMatchersLocal(this.excludeNodes);
                return matchers.some(m => m(nm));
            },

            isNodeRowExcluded(node) {
                if (!node) return false;
                return Boolean(
                    node.excluded
                    || this.isNodeExcluded(node.name)
                    || (node.excludeTargetName && this.isNodeExcluded(node.excludeTargetName))
                );
            },

            findMatchingExcludeRule(nodeName) {
                const nm = String(nodeName || '').trim();
                if (!nm || !this.excludeNodes || !this.excludeNodes.trim()) return '';
                const strippedLines = stripCommentsPreservingLines(this.excludeNodes, { mode: 'exclude' }).split(/\r?\n/);
                for (const line of strippedLines) {
                    const rawRule = line.trim();
                    if (!rawRule) continue;
                    const matcher = buildPatternMatcherLocal(rawRule);
                    if (matcher && matcher(nm)) return rawRule;
                }
                return '';
            },

            getExcludeLineCount() {
                return this.getActiveExcludeRules().length;
            },

            syncExcludeEditorAfterMutation() {
                if (typeof localStorage !== 'undefined' && localStorage.setItem) {
                    localStorage.setItem('subsinkerExcludeNodes', this.excludeNodes);
                }
                this._lastEffectiveExclude = compactExcludeRulesLocal(this.excludeNodes || '');
                this.markSnapshotDirty();
                this.markLinksStale();
                this.syncWorkspaceBadge();
                if (!this.recomputePreviewFromCache() && this.previewData && typeof fetch === 'function') {
                    Promise.resolve().then(() => this.previewNodes(true));
                }
            },

            unexcludeRule(targetRawRule) {
                const target = String(targetRawRule || '').trim();
                if (!target || !this.excludeNodes) return false;
                const rawLines = this.excludeNodes.split(/\r?\n/);
                const strippedLines = stripCommentsPreservingLines(this.excludeNodes, { mode: 'exclude' }).split(/\r?\n/);
                const targetLower = target.toLowerCase();
                const targetExactName = targetLower.startsWith('exact:') ? target.slice(6).trim() : '';
                let removed = false;
                const keptLines = [];
                for (let idx = 0; idx < rawLines.length; idx++) {
                    const active = (strippedLines[idx] || '').trim();
                    const matchesDirect = active === target
                        || (targetExactName && (
                            active.toLowerCase() === `exact:${targetExactName.toLowerCase()}`
                            || active === targetExactName
                        ));
                    if (active && matchesDirect) {
                        removed = true;
                        continue;
                    }
                    keptLines.push(rawLines[idx]);
                }
                if (!removed) return false;
                this.excludeNodes = keptLines.join('\n').trim();
                this.syncExcludeEditorAfterMutation();
                const displayLabel = targetExactName || target;
                this.notify(`已撤销屏蔽「${displayLabel}」，节点已即时恢复`, 'success');
                return true;
            },

            clearAllExcludedNodes() {
                if (!this.excludeNodes || !this.excludeNodes.trim()) return false;
                this.excludeNodes = '';
                this.syncExcludeEditorAfterMutation();
                this.notify('已撤销全部屏蔽规则并恢复所有被屏蔽节点', 'success');
                return true;
            },

            openExcludeRulesWorkspace() {
                this.showExcludeEditor = true;
                this.switchWorkspace('rules');
            },

            appendExcludeNodeNames(names = []) {
                const validNames = names.map(n => String(n || '').trim()).filter(Boolean);
                if (!validNames.length) return 0;
                const rawLines = (this.excludeNodes || '')
                    .split(/\r?\n/)
                    .filter(l => l.trim().length > 0);
                const activeSet = new Set(
                    stripCommentsPreservingLines(this.excludeNodes || '', { mode: 'exclude' })
                        .split(/\r?\n/)
                        .map(l => l.trim())
                        .filter(Boolean)
                );
                let added = 0;
                for (const name of validNames) {
                    const rule = `exact:${name}`;
                    if (!activeSet.has(rule) && !activeSet.has(name)) {
                        rawLines.push(rule);
                        activeSet.add(rule);
                        added++;
                    }
                }
                if (added > 0) {
                    this.excludeNodes = rawLines.join('\n');
                    this.showExcludeEditor = true;
                    if (typeof localStorage !== 'undefined' && localStorage.setItem) {
                        localStorage.setItem('subsinkerExcludeNodes', this.excludeNodes);
                    }
                }
                return added;
            },

            excludeSingleNode(node) {
                if (!node || !node.name) return;
                const displayName = String(node.name || '').trim();
                const targetName = String(node.excludeTargetName || displayName).trim();
                const exactDisplayRule = `exact:${displayName}`;
                const exactTargetRule = `exact:${targetName}`;
                if (this.unexcludeRule(exactDisplayRule) || (targetName !== displayName && this.unexcludeRule(exactTargetRule))) {
                    return;
                }
                if (this.isNodeRowExcluded(node)) {
                    const matchedRule = this.findMatchingExcludeRule(displayName) || (targetName !== displayName ? this.findMatchingExcludeRule(targetName) : '');
                    this.notify(
                        matchedRule
                            ? `节点「${displayName}」由排除规则「${matchedRule}」命中，可在排除规则编辑器中调整`
                            : `节点「${displayName}」由自定义排除规则命中，可在排除规则编辑器中调整`,
                        'info',
                        {
                            label: '编辑规则',
                            onClick: () => this.openExcludeRulesWorkspace()
                        }
                    );
                    return;
                }
                const added = this.appendExcludeNodeNames([targetName]);
                if (added > 0) {
                    this.syncExcludeEditorAfterMutation();
                    this.notify(`已屏蔽节点「${displayName}」`, 'success', {
                        label: '撤销屏蔽',
                        onClick: () => this.unexcludeRule(exactTargetRule)
                    });
                }
            },

            getDeadRemovableNodes() {
                const nodes = (this.previewData?.nodes || []).filter(n => !n?.excluded);
                return nodes.filter(n => this.nodeDelayMap[n.name] === -1);
            },

            removeDeadProbedNodes() {
                const deadNodes = this.getDeadRemovableNodes();
                if (!deadNodes.length) return;
                const manualDead = deadNodes.filter(n => n.removableSingle && n.startLine);
                const remoteDead = deadNodes.filter(n => !(n.removableSingle && n.startLine));

                let addedRemote = 0;
                if (remoteDead.length > 0) {
                    addedRemote = this.appendExcludeNodeNames(remoteDead.map(n => n.excludeTargetName || n.name));
                }
                this.nodeDelayMap = {};

                if (manualDead.length > 0) {
                    const summary = remoteDead.length > 0
                        ? `已从输入源移除 ${manualDead.length} 个手工死节点，并将 ${addedRemote} 个远程订阅内死节点加入动态屏蔽名单`
                        : `已一键剔除 ${manualDead.length} 个本机实测超时的手工死节点`;
                    this.removeLineRanges(
                        manualDead.map(n => ({ startLine: n.startLine, endLine: n.endLine })),
                        summary,
                        true
                    );
                } else if (addedRemote > 0) {
                    this.syncExcludeEditorAfterMutation();
                    this.notify(`已将 ${addedRemote} 个远程订阅内死节点标记为屏蔽（可在当前行随时撤销）`, 'success');
                }
            },

            applyPredefinedRule() {
                if (this.selectedPredefinedRule === 'custom') return;
                const rules = window.PREDEFINED_RULE_SETS;
                if (rules && rules[this.selectedPredefinedRule]) {
                    this.selectedRules = rules[this.selectedPredefinedRule];
                }
            },

            getSubconverterUrl() {
                const origin = window.location.origin;
                const params = new URLSearchParams();

                if (this.selectedPredefinedRule && this.selectedPredefinedRule !== 'custom') {
                    params.append('selectedRules', this.selectedPredefinedRule);
                } else if (this.selectedPredefinedRule === 'custom') {
                    params.append('selectedRules', JSON.stringify(this.selectedRules));
                }

                try {
                    const customRulesInput = document.querySelector('input[name="customRules"]');
                    const customRules = customRulesInput && customRulesInput.value ? JSON.parse(customRulesInput.value) : [];
                    if (Array.isArray(customRules) && customRules.length > 0) {
                        params.append('customRules', JSON.stringify(customRules));
                    }
                } catch { }

                if (!this.includeAutoSelect) {
                    params.append('include_auto_select', 'false');
                }

                if (this.groupByCountry) {
                    params.append('group_by_country', 'true');
                }

                const appLang = window.APP_LANG || 'zh-CN';
                if (appLang !== 'zh-CN') {
                    params.append('lang', appLang);
                }

                const queryString = params.toString();
                return origin + '/subconverter' + (queryString ? '?' + queryString : '');
            },

            copySubconverterUrl() {
                const url = this.getSubconverterUrl();
                navigator.clipboard.writeText(url).then(() => {
                    this.subconverterCopied = true;
                    this.notify('已复制 Subconverter 外部配置地址', 'success');
                    setTimeout(() => this.subconverterCopied = false, 2000);
                }).catch(() => {});
            },

            resetConfigValidation() {
                this.configValidationState = '';
                this.configValidationMessage = '';
            },

            computeLineDiff(beforeText, afterText, contextLines = 3) {
                const splitClean = (s) => {
                    const str = String(s || '').replace(/\r\n/g, '\n');
                    return str ? str.split('\n') : [];
                };
                const a = splitClean(beforeText);
                const b = splitClean(afterText);
                if (a.length === b.length && a.every((ln, idx) => ln === b[idx])) {
                    return { rows: [], addedCount: 0, removedCount: 0, hasChanges: false };
                }
                let pfx = 0;
                const minLen = Math.min(a.length, b.length);
                while (pfx < minLen && a[pfx] === b[pfx]) pfx++;
                let sfx = 0;
                while ((pfx + sfx) < minLen && a[a.length - 1 - sfx] === b[b.length - 1 - sfx]) sfx++;

                const ops = [];
                for (let i = 0; i < pfx; i++) {
                    ops.push({ type: 'same', oldLine: i + 1, newLine: i + 1, text: a[i] });
                }

                const aMid = a.slice(pfx, a.length - sfx);
                const bMid = b.slice(pfx, b.length - sfx);
                let addedCount = 0;
                let removedCount = 0;

                if (aMid.length * bMid.length <= 70000) {
                    const m = aMid.length;
                    const n = bMid.length;
                    const dp = Array.from({ length: m + 1 }, () => new Int32Array(n + 1));
                    for (let i = m - 1; i >= 0; i--) {
                        for (let j = n - 1; j >= 0; j--) {
                            dp[i][j] = aMid[i] === bMid[j]
                                ? dp[i + 1][j + 1] + 1
                                : Math.max(dp[i + 1][j], dp[i][j + 1]);
                        }
                    }
                    let i = 0;
                    let j = 0;
                    while (i < m && j < n) {
                        if (aMid[i] === bMid[j]) {
                            ops.push({ type: 'same', oldLine: pfx + i + 1, newLine: pfx + j + 1, text: aMid[i] });
                            i++; j++;
                        } else if (dp[i + 1][j] >= dp[i][j + 1]) {
                            ops.push({ type: 'del', oldLine: pfx + i + 1, newLine: '', text: aMid[i] });
                            removedCount++; i++;
                        } else {
                            ops.push({ type: 'add', oldLine: '', newLine: pfx + j + 1, text: bMid[j] });
                            addedCount++; j++;
                        }
                    }
                    while (i < m) {
                        ops.push({ type: 'del', oldLine: pfx + i + 1, newLine: '', text: aMid[i] });
                        removedCount++; i++;
                    }
                    while (j < n) {
                        ops.push({ type: 'add', oldLine: '', newLine: pfx + j + 1, text: bMid[j] });
                        addedCount++; j++;
                    }
                } else {
                    for (let i = 0; i < aMid.length; i++) {
                        ops.push({ type: 'del', oldLine: pfx + i + 1, newLine: '', text: aMid[i] });
                        removedCount++;
                    }
                    for (let j = 0; j < bMid.length; j++) {
                        ops.push({ type: 'add', oldLine: '', newLine: pfx + j + 1, text: bMid[j] });
                        addedCount++;
                    }
                }

                for (let k = 0; k < sfx; k++) {
                    const ai = a.length - sfx + k;
                    const bi = b.length - sfx + k;
                    ops.push({ type: 'same', oldLine: ai + 1, newLine: bi + 1, text: a[ai] });
                }

                const keep = new Uint8Array(ops.length);
                for (let idx = 0; idx < ops.length; idx++) {
                    if (ops[idx].type !== 'same') {
                        const lo = Math.max(0, idx - contextLines);
                        const hi = Math.min(ops.length - 1, idx + contextLines);
                        for (let c = lo; c <= hi; c++) keep[c] = 1;
                    }
                }

                const rows = [];
                let idx = 0;
                while (idx < ops.length) {
                    if (keep[idx]) {
                        rows.push(ops[idx]);
                        idx++;
                        if (rows.length >= 420) {
                            const rest = ops.length - idx;
                            if (rest > 0) {
                                rows.push({ type: 'skip', count: rest, text: `… 已截断后续 ${rest} 行差异预览 …` });
                            }
                            break;
                        }
                    } else {
                        let end = idx;
                        while (end < ops.length && !keep[end]) end++;
                        const skipped = end - idx;
                        rows.push({ type: 'skip', count: skipped, text: `… 已折叠 ${skipped} 行未变更内容 …` });
                        idx = end;
                    }
                }

                return { rows, addedCount, removedCount, hasChanges: addedCount > 0 || removedCount > 0 };
            },

            getBaseConfigBaselineInfo() {
                const hasSaved = Boolean(
                    this._savedBaseConfigBaseline &&
                    (!this._savedBaseConfigBaselineType || this._savedBaseConfigBaselineType === this.configType)
                );
                if (hasSaved) {
                    return {
                        baselineText: this._savedBaseConfigBaseline,
                        sourceLabel: this.currentConfigId ? `上次保存底包 (${this.currentConfigId})` : '上次保存底包'
                    };
                }
                const defaults = (typeof window !== 'undefined' && window.DEFAULT_BASE_CONFIGS) || {};
                return {
                    baselineText: defaults[this.configType] || '',
                    sourceLabel: `系统内置默认模板 (${this.configType.toUpperCase()})`
                };
            },

            openBaseConfigDiffPreview(withSaveConfirm = false) {
                const draftText = this.configEditor || '';
                if (!draftText.trim()) {
                    const msg = this.configContentRequiredText || window.APP_TRANSLATIONS?.configContentRequired || '请先输入底包配置内容';
                    this.notify(msg, 'info');
                    return false;
                }
                const { baselineText, sourceLabel } = this.getBaseConfigBaselineInfo();
                const diff = this.computeLineDiff(baselineText, draftText, 3);
                this.diffModalKind = 'baseConfig';
                this.diffModalTitle = withSaveConfirm ? '覆盖已保存底包前差异确认' : '底包配置模板差异预览（只读）';
                this.diffModalSubtitle = `对比基准：${sourceLabel} → 当前编辑器草稿`;
                this.diffModalConfirmLabel = withSaveConfirm ? '确认覆盖并保存底包' : (diff.hasChanges ? '保存并应用此底包' : '');
                this.diffInputSection = null;
                this.diffPolicyChanges = [];
                this.diffBaseConfigSection = {
                    title: `底包模板 (${this.configType.toUpperCase()})`,
                    ...diff
                };
                this._pendingDiffSnapshot = null;
                this.diffModalOpen = true;
                return true;
            },

            async requestSaveBaseConfig() {
                const content = (this.configEditor || '').trim();
                if (!content) {
                    return this.saveBaseConfig();
                }
                const hasActiveSavedOverwrite = Boolean(
                    this.currentConfigId &&
                    this._savedBaseConfigBaseline &&
                    this._savedBaseConfigBaselineType === this.configType &&
                    this._savedBaseConfigBaseline.replace(/\r\n/g, '\n').trim() !== content.replace(/\r\n/g, '\n')
                );
                if (hasActiveSavedOverwrite) {
                    this.openBaseConfigDiffPreview(true);
                    return;
                }
                return this.saveBaseConfig();
            },

            closeDiffModal() {
                this.diffModalOpen = false;
                this._pendingDiffSnapshot = null;
            },

            async confirmDiffApply() {
                const kind = this.diffModalKind;
                const targetSnap = this._pendingDiffSnapshot;
                this.closeDiffModal();
                if (kind === 'snapshot' && targetSnap) {
                    return this.restoreSnapshot(targetSnap);
                }
                if (kind === 'baseConfig') {
                    return this.saveBaseConfig();
                }
                return false;
            },

            async saveBaseConfig() {
                const content = (this.configEditor || '').trim();
                if (!content) {
                    const msg = this.configContentRequiredText || window.APP_TRANSLATIONS.configContentRequired;
                    this.notify(msg, 'error');
                    if (!window.document && typeof alert === 'function') alert(msg);
                    return;
                }

                let payloadContent = this.configEditor;
                try {
                    if (this.configType === 'surge') {
                        const { configObject } = parseSurgeConfigInput(this.configEditor);
                        payloadContent = JSON.stringify(configObject);
                    } else if (this.configType === 'clash') {
                        payloadContent = compactYamlTextLocal(this.configEditor);
                    } else {
                        const parsed = JSON.parse(stripJsoncComments(this.configEditor));
                        payloadContent = JSON.stringify(parsed);
                    }
                } catch (parseError) {
                    const prefix = window.APP_TRANSLATIONS.configValidationError || '配置验证错误：';
                    const msg = `${prefix} ${parseError?.message || ''}`.trim();
                    this.notify(msg, 'error');
                    return;
                }

                this.savingConfig = true;
                try {
                    const response = await fetch('/config', {
                        method: 'POST',
                        headers: {
                            'Content-Type': 'application/json'
                        },
                        body: JSON.stringify({
                            type: this.configType,
                            content: payloadContent
                        })
                    });
                    const responseText = await response.text();
                    if (!response.ok) {
                        throw new Error(responseText || response.statusText || 'Request failed');
                    }
                    const configId = responseText.trim();
                    if (!configId) {
                        throw new Error('Missing config ID');
                    }
                    this.currentConfigId = configId;
                    this._savedBaseConfigBaseline = this.configEditor;
                    this._savedBaseConfigBaselineType = this.configType;
                    if (typeof localStorage !== 'undefined' && localStorage.setItem) {
                        localStorage.setItem('subsinkerSavedBaseConfigBaseline', this.configEditor);
                        localStorage.setItem('subsinkerSavedBaseConfigType', this.configType);
                    }
                    this.updateConfigIdInUrl(configId);
                    this.markLinksStale();

                    const successMessage = window.APP_TRANSLATIONS.saveConfigSuccess || '配置保存成功！';
                    this.notify(`${successMessage} (${configId})`, 'success');
                } catch (error) {
                    console.error('Failed to save base config:', error);
                    const errorPrefix = this.configSaveFailedText || window.APP_TRANSLATIONS.configSaveFailed || '保存配置失败';
                    this.notify(`${errorPrefix}: ${error?.message || '未知错误'}`, 'error');
                } finally {
                    this.savingConfig = false;
                }
            },

            validateBaseConfig() {
                const content = (this.configEditor || '').trim();
                if (!content) {
                    this.configValidationState = 'error';
                    this.configValidationMessage = this.configContentRequiredText || window.APP_TRANSLATIONS.configContentRequired;
                    return;
                }

                try {
                    if (this.configType === 'clash') {
                        if (!window.jsyaml || !window.jsyaml.load) {
                            throw new Error(window.APP_TRANSLATIONS.parserUnavailable || '解析器未就绪，请刷新后重试');
                        }
                        window.jsyaml.load(stripCommentsPreservingLines(content));
                        this.configValidationState = 'success';
                        this.configValidationMessage =
                            window.APP_TRANSLATIONS.validYamlConfig || 'YAML 配置格式有效';
                    } else if (this.configType === 'surge') {
                        parseSurgeConfigInput(this.configEditor);
                        this.configValidationState = 'success';
                        this.configValidationMessage =
                            window.APP_TRANSLATIONS.validJsonConfig || 'JSON 配置格式有效';
                    } else {
                        JSON.parse(stripJsoncComments(content));
                        this.configValidationState = 'success';
                        this.configValidationMessage =
                            window.APP_TRANSLATIONS.validJsonConfig || 'JSON 配置格式有效';
                    }
                } catch (error) {
                    this.configValidationState = 'error';
                    const prefix = window.APP_TRANSLATIONS.configValidationError || '配置验证错误：';
                    this.configValidationMessage = `${prefix}${error?.message || ''}`;
                }
            },

            clearBaseConfig() {
                if (confirm(window.APP_TRANSLATIONS.confirmClearConfig)) {
                    this.configEditor = '';
                    localStorage.removeItem('configEditor');
                    this.currentConfigId = '';
                    this.updateConfigIdInUrl(null);
                    this.markLinksStale();
                }
            },

            hasResettableState() {
                return Boolean(
                    (this.input && this.input.trim()) ||
                    this.generatedLinks ||
                    this.previewData ||
                    this.activeSnapshot ||
                    (this.clashMode === 'custom' || this.clashMode === 'standard') ||
                    !this.dedupeNodes ||
                    !this.filterInfoNodes ||
                    (this.excludeNodes && this.excludeNodes.trim()) ||
                    this.selectedPredefinedRule !== 'balanced' ||
                    this.groupByCountry ||
                    !this.includeAutoSelect ||
                    this.expandProviders ||
                    this.enableClashUI ||
                    (this.externalController && this.externalController.trim()) ||
                    (this.externalUiDownloadUrl && this.externalUiDownloadUrl.trim()) ||
                    (this.customUA && this.customUA.trim()) ||
                    (this.configEditor && this.configEditor.trim()) ||
                    this.currentConfigId ||
                    (this.rulesetMirror && this.rulesetMirror !== 'gh-proxy') ||
                    this.clientOnlyShortLink ||
                    (this.customShortCode && this.customShortCode.trim()) ||
                    this.getCurrentCustomRules().length > 0
                );
            },

            clearAll() {
                if (this.isInputLocked()) return;
                const confirmFn = typeof confirm === 'function' ? confirm : () => true;
                const promptMsg = (window.APP_TRANSLATIONS && window.APP_TRANSLATIONS.confirmClearAll)
                    || '确定要重置并清空所有输入源及自定义配置吗？此操作不可撤销。';
                if (!confirmFn(promptMsg)) {
                    return;
                }
                this._restoringSnapshot = true;
                this.input = '';
                this.clashMode = 'inline';
                this.dedupeNodes = true;
                this.filterInfoNodes = true;
                this.excludeNodes = '';
                this.rulesetMirror = 'gh-proxy';
                this.clientOnlyShortLink = false;
                this.showExcludeEditor = false;
                this.showGlobalFetchEditor = false;
                this.selectedPredefinedRule = 'balanced';
                this.applyPredefinedRule();
                this.groupByCountry = false;
                this.includeAutoSelect = true;
                this.expandProviders = false;
                this.enableClashUI = false;
                this.externalController = '';
                this.externalUiDownloadUrl = '';
                this.customUA = '';
                this.sourcePolicyDraft = createEmptySourcePolicyDraft();
                this.configType = 'singbox';
                this.configEditor = '';
                this.currentConfigId = '';
                this.resetConfigValidation();
                this.customShortCode = '';
                this.generatedLinks = null;
                this.shortenedLinks = null;
                this.linksStale = false;
                this.outputTab = 'links';
                this.previewData = null;
                this._cachedPreviewBase = null;
                this.previewStale = false;
                this.previewPanelCollapsed = false;
                this.showPreviewNodesTable = false;
                this.nodeSearchQuery = '';
                this.selectedSourceFilter = 0;
                this.inspectedSourceIndex = 0;
                this.nodeSourceCache = {};
                this.closeInspectedNode();
                this.closeInspectedIpNode();
                this.nodeIpProbeMap = {};
                this.nodeIpProbingMap = {};
                this.nodeDelayMap = {};
                this.validationMessage = '';
                this.activeSnapshot = null;
                this.preSnapshotDraft = null;
                this._lastSyncedConversionSignature = '';
                this._lastEffectiveInput = '';
                this._lastEffectiveExclude = '';
                this._lastEffectiveBaseConfig = '';
                this.showAdvanced = false;
                this.previewClashConfigOpen = false;

                if (typeof window !== 'undefined' && window.SubSinkerEditor) {
                    window.SubSinkerEditor.setConfigType('configEditor', 'singbox');
                }
                if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
                    window.dispatchEvent(new CustomEvent('restore-custom-rules', {
                        detail: { rules: [] }
                    }));
                }
                if (typeof localStorage !== 'undefined' && localStorage.removeItem) {
                    [
                        'inputTextarea',
                        'subsinkerClashMode',
                        'clashMode',
                        'subsinkerDedupeNodes',
                        'subsinkerFilterInfoNodes',
                        'subsinkerExcludeNodes',
                        'subsinkerRulesetMirror',
                        'subsinkerClientOnlyShortLink',
                        'advancedToggle',
                        'groupByCountry',
                        'includeAutoSelect',
                        'expandProviders',
                        'enableClashUI',
                        'externalController',
                        'externalUiDownloadUrl',
                        'userAgent',
                        'configEditor',
                        'configType',
                        'customShortCode'
                    ].forEach((key) => localStorage.removeItem(key));
                }
                if (typeof window !== 'undefined' && window.location && window.history?.replaceState) {
                    this.updateConfigIdInUrl(null);
                }
                if (typeof this.$nextTick === 'function') {
                    this.$nextTick(() => { this._restoringSnapshot = false; });
                } else {
                    this._restoringSnapshot = false;
                }
                this.emitHistoryState();
                this.notify('已重置并清空所有输入源与自定义配置', 'info');
            },

            updateConfigIdInUrl(configId) {
                const url = new URL(window.location.href);
                if (configId) {
                    url.searchParams.set('configId', configId);
                } else {
                    url.searchParams.delete('configId');
                }
                window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
            },

            handleFormSubmit() {
                if (!(this.input || '').trim()) {
                    this.validationMessage = '请先粘贴或输入至少一条订阅地址或节点链接。';
                    this.notify(this.validationMessage, 'error');
                    if (typeof window !== 'undefined' && window.SubSinkerEditor && window.SubSinkerEditor.getView('input')) {
                        window.SubSinkerEditor.getView('input').focus();
                    } else if (typeof document !== 'undefined') {
                        document.getElementById('input')?.focus();
                    }
                    return Promise.resolve();
                }
                return this.submitForm();
            },

            async submitForm() {
                this.generatedLinks = null;
                this.linksStale = false;
                this.validationMessage = '';
                this.shortenedLinks = null;
                const rawTrimmed = (this.input || '').trim();
                const cleanConfig = compactMixedInputWithLineMapLocal(this.input || '').compacted;
                if (rawTrimmed && !cleanConfig) {
                    this.validationMessage = '当前输入仅包含注释，请至少取消注释或输入一条有效订阅/节点。';
                    this.notify(this.validationMessage, 'error');
                    return;
                }
                const cleanExclude = compactExcludeRulesLocal(this.excludeNodes || '');
                this._lastEffectiveInput = cleanConfig;
                this._lastEffectiveExclude = cleanExclude;
                this.loading = true;
                try {
                    if (this.clashMode !== 'custom' && this.clashMode !== 'standard') {
                        const mode = this.clashMode;
                        let result;
                        if (this.previewData && !this.previewStale && !this.previewData.isScopedPreview && Number(this.previewData.nodeCount) > 0) {
                            // Reuse fresh health-check results directly — saves a full Cloudflare Worker + upstream fetch round-trip!
                            result = {
                                nodeCount: this.previewData.nodeCount,
                                warnings: Array.isArray(this.previewData.warnings) ? this.previewData.warnings : []
                            };
                        } else {
                            const response = await fetch('/clash/validate', {
                                method: 'POST', headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify({
                                    config: cleanConfig,
                                    mode,
                                    ua: this.customUA,
                                    dedupe: this.dedupeNodes,
                                    filterInfoNodes: this.filterInfoNodes,
                                    exclude: cleanExclude,
                                    replace: this.nodeReplace || '',
                                    rename: (this.nodeRename || '').trim()
                                })
                            });
                            if (response.status === 401) {
                                this.notify('登录会话已过期，正在返回登录页…', 'error');
                                if (typeof window !== 'undefined' && window.location?.reload) {
                                    setTimeout(() => window.location.reload(), 600);
                                }
                                return;
                            }
                            if (!response.ok) throw new Error(await response.text());
                            result = await response.json();
                        }
                        if (compactMixedInputWithLineMapLocal(this.input || '').compacted !== cleanConfig || this.clashMode !== mode) return;
                        this.validationMessage = `${result.nodeCount} 个有效节点。${(result.warnings || []).join(' ')}`;
                        const validInterval = (() => {
                            const rawInt = String(this.updateIntervalHours || '').trim();
                            if (!/^\d+$/.test(rawInt)) return '';
                            const n = Number(rawInt);
                            return (Number.isInteger(n) && n >= 1 && n <= 8760) ? String(n) : '';
                        })();
                        const params = new URLSearchParams({ config: cleanConfig, clash_mode: mode });
                        if (this.customUA && this.customUA.trim()) params.set('ua', this.customUA.trim());
                        if (!this.dedupeNodes) params.set('dedupe', 'false');
                        if (this.filterInfoNodes) params.set('filter_info_nodes', 'true');
                        if (cleanExclude) params.set('exclude', cleanExclude);
                        if (this.nodeReplace && this.nodeReplace.trim()) params.set('replace', this.nodeReplace);
                        if (this.nodeRename && this.nodeRename.trim()) params.set('rename', this.nodeRename.trim());
                        if (validInterval) params.set('update_interval', validInterval);
                        if (this.clientOnlyShortLink) params.set('client_only', 'true');
                        this.generatedLinks = {
                            clash: `${window.location.origin}/clash?${params}`
                        };
                        this.outputTab = 'links';
                        this.linksStale = false;
                        this.recordConversionSnapshot({
                            linkTargets: ['clash'],
                            nodeCount: Number(result.nodeCount) || 0
                        });
                        this.scrollToOutput('subscription-results');
                        return;
                    }

                    const customRulesInput = typeof document !== 'undefined' ? document.querySelector('input[name="customRules"]') : null;
                    const customRules = customRulesInput && customRulesInput.value ? JSON.parse(customRulesInput.value) : [];

                    const origin = window.location.origin;
                    const params = new URLSearchParams();
                    params.append('config', cleanConfig);
                    if (this.customUA && this.customUA.trim()) {
                        params.append('ua', this.customUA.trim());
                    }
                    params.append('selectedRules', JSON.stringify(this.selectedRules));
                    params.append('customRules', JSON.stringify(customRules));

                    const validInterval = (() => {
                        const rawInt = String(this.updateIntervalHours || '').trim();
                        if (!/^\d+$/.test(rawInt)) return '';
                        const n = Number(rawInt);
                        return (Number.isInteger(n) && n >= 1 && n <= 8760) ? String(n) : '';
                    })();

                    if (this.groupByCountry) params.append('group_by_country', 'true');
                    if (!this.includeAutoSelect) params.append('include_auto_select', 'false');
                    if (this.expandProviders) params.append('expand_providers', 'true');
                    if (!this.dedupeNodes) params.set('dedupe', 'false');
                    if (this.filterInfoNodes) params.set('filter_info_nodes', 'true');
                    if (cleanExclude) params.set('exclude', cleanExclude);
                    if (this.nodeReplace && this.nodeReplace.trim()) params.set('replace', this.nodeReplace);
                    if (this.nodeRename && this.nodeRename.trim()) params.set('rename', this.nodeRename.trim());
                    if (validInterval) params.set('update_interval', validInterval);
                    if (this.rulesetMirror && this.rulesetMirror !== 'gh-proxy') params.set('ruleset_mirror', this.rulesetMirror.trim());
                    if (this.clientOnlyShortLink) params.set('client_only', 'true');
                    if (this.enableClashUI) params.append('enable_clash_ui', 'true');
                    if (this.externalController) params.append('external_controller', this.externalController);
                    if (this.externalUiDownloadUrl) params.append('external_ui_download_url', this.externalUiDownloadUrl);

                    const search = window.location?.search || '';
                    const urlParams = new URLSearchParams(search);
                    const configId = this.currentConfigId || urlParams.get('configId');
                    if (configId) {
                        params.append('configId', configId);
                    }

                    const queryString = params.toString();

                    this.generatedLinks = {
                        auto: origin + '/auto?' + queryString,
                        xray: origin + '/xray?' + queryString,
                        singbox: origin + '/singbox?' + queryString,
                        clash: origin + '/clash?' + queryString,
                        clashLegacy: origin + '/clash?clash_kernel=legacy&' + queryString,
                        surge: origin + '/surge?' + queryString,
                        loon: origin + '/loon?' + queryString,
                        quanx: origin + '/quanx?' + queryString,
                        surfboard: origin + '/surfboard?' + queryString
                    };
                    this.outputTab = 'links';
                    this.linksStale = false;

                    this.recordConversionSnapshot({
                        linkTargets: ['xray', 'singbox', 'clash', 'surge'],
                        nodeCount: Number(this.previewData?.nodeCount) || 0
                    });

                    this.scrollToOutput('subscription-results');

                } catch (error) {
                    this.validationMessage = (this.clashMode === 'custom' || this.clashMode === 'standard')
                        ? window.APP_TRANSLATIONS.errorGeneratingLinks : error.message;
                    this.notify(this.validationMessage, 'error');
                    if (typeof window.document === 'undefined' && typeof alert === 'function') {
                        alert(window.APP_TRANSLATIONS.errorGeneratingLinks);
                    }
                } finally {
                    this.loading = false;
                }
            },

            async shortenLinks(silent = false) {
                if (this.shortenedLinks) {
                    if (!silent) {
                        this.notify(window.APP_TRANSLATIONS.alreadyShortened, 'info');
                        if (typeof window.document === 'undefined' && typeof alert === 'function') {
                            alert(window.APP_TRANSLATIONS.alreadyShortened);
                        }
                    }
                    return { ok: true, code: this.customShortCode };
                }

                if (!this.generatedLinks) {
                    return { ok: false, status: 0, message: 'No generated links' };
                }

                this.shortening = true;
                let failureStatus = 0;
                try {
                    const origin = window.location.origin;
                    const generated = this.generatedLinks;
                    const payload = { url: generated.clash };
                    const shortCode = this.customShortCode.trim();
                    if (shortCode) payload.shortCode = shortCode;
                    const response = await fetch(`${origin}/shorten-v2`, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify(payload)
                    });
                    if (response.status === 401) {
                        failureStatus = 401;
                        this.notify('登录会话已过期，正在返回登录页…', 'error');
                        if (typeof window !== 'undefined' && window.location?.reload) {
                            setTimeout(() => window.location.reload(), 600);
                        }
                        return { ok: false, status: 401, message: 'Unauthorized' };
                    }
                    if (!response.ok) {
                        failureStatus = response.status;
                        throw new Error(await response.text());
                    }
                    const returnedCode = (await response.text()).trim();
                    const prefixMap = { auto: 'a', xray: 'x', singbox: 'b', clash: 'c', clashLegacy: 'k', surge: 's', loon: 'l', quanx: 'q', surfboard: 'f' };
                    if (this.generatedLinks === generated) {
                        this.shortenedLinks = Object.fromEntries(Object.entries(prefixMap).filter(([type]) => generated[type]).map(([type, prefix]) => [
                            type, `${origin}/${prefix}/${encodeURIComponent(returnedCode)}`
                        ]));
                    }
                    this.customShortCode = returnedCode;
                    localStorage.setItem('customShortCode', returnedCode);
                    const snapshotTargets = ['xray', 'singbox', 'clash', 'surge'].filter(k => Boolean(generated && generated[k]));
                    this.recordConversionSnapshot({
                        linkTargets: snapshotTargets.length ? snapshotTargets : ['clash'],
                        shortCode: returnedCode,
                        shortened: true,
                        nodeCount: Number(this.previewData?.nodeCount) || 0
                    });
                    this.notify('已发布固定短链接，后续修改节点可沿用此代码原址更新', 'success');
                    return { ok: true, code: returnedCode };
                } catch (error) {
                    this.validationMessage = error.message;
                    this.notify(error.message || window.APP_TRANSLATIONS.shortenFailed, 'error');
                    if (typeof window.document === 'undefined' && typeof alert === 'function') {
                        alert(window.APP_TRANSLATIONS.shortenFailed);
                    }
                    return { ok: false, status: failureStatus, message: error.message };
                } finally {
                    this.shortening = false;
                }
            },

            async rotateShortCode() {
                if (!this.generatedLinks || !this.generatedLinks.clash) {
                    this.notify('请先生成订阅链接后再执行短码轮换', 'info');
                    return { ok: false };
                }
                const oldCode = (this.customShortCode || '').trim();
                this.rotatingShortCode = true;
                try {
                    const origin = window.location.origin;
                    const generated = this.generatedLinks;
                    const response = await fetch(`${origin}/shorten-v2`, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                            url: generated.clash,
                            revokeCode: oldCode,
                            forceRotate: true
                        })
                    });
                    if (!response.ok) {
                        throw new Error(await response.text());
                    }
                    const newCode = (await response.text()).trim();
                    const prefixMap = { auto: 'a', xray: 'x', singbox: 'b', clash: 'c', clashLegacy: 'k', surge: 's', loon: 'l', quanx: 'q', surfboard: 'f' };
                    if (this.generatedLinks === generated) {
                        this.shortenedLinks = Object.fromEntries(Object.entries(prefixMap).filter(([type]) => generated[type]).map(([type, prefix]) => [
                            type, `${origin}/${prefix}/${encodeURIComponent(newCode)}`
                        ]));
                    }
                    this.customShortCode = newCode;
                    localStorage.setItem('customShortCode', newCode);
                    this.notify(oldCode ? '已作废旧短码并生成全新安全短链（旧链接已失效）' : '已生成全新安全短码', 'success');
                    return { ok: true, code: newCode, revoked: oldCode };
                } catch (error) {
                    this.notify(error?.message || '短码轮换失败', 'error');
                    return { ok: false, message: error?.message };
                } finally {
                    this.rotatingShortCode = false;
                }
            },

            handleInputChange(val) {
                if (this.parseDebounceTimer) {
                    clearTimeout(this.parseDebounceTimer);
                }

                if (!val || !val.trim()) {
                    return;
                }

                this.parseDebounceTimer = setTimeout(() => {
                    const candidate = stripCommentsPreservingLines(val).trim();
                    if (candidate) {
                        this.tryParseSubscriptionUrl(candidate);
                    }
                }, 500);
            },

            isSubscriptionUrl(text) {
                if (!text || text.includes('\n')) {
                    return false;
                }

                try {
                    const url = new URL(text);
                    if (window.location?.origin && url.origin !== window.location.origin) {
                        return false;
                    }

                    const pathMatch = url.pathname.match(/^\/([abcxslqfk])\/([a-zA-Z0-9_-]+)$/);
                    if (pathMatch) {
                        return true;
                    }

                    const fullMatch = url.pathname.match(/^\/(auto|singbox|clash|xray|surge|loon|quanx|surfboard)$/);
                    if (fullMatch && url.search) {
                        return true;
                    }

                    return false;
                } catch {
                    return false;
                }
            },

            async tryParseSubscriptionUrl(text) {
                if (!this.isSubscriptionUrl(text)) {
                    return;
                }

                this.parsingUrl = true;
                try {
                    let urlToParse;

                    try {
                        urlToParse = new URL(text);
                    } catch {
                        return;
                    }

                    const shortMatch = urlToParse.pathname.match(/^\/([abcxslqfk])\/([a-zA-Z0-9_-]+)$/);

                    if (shortMatch) {
                        const response = await fetch(`/resolve?url=${encodeURIComponent(text)}`);
                        if (!response.ok) {
                            console.warn('Failed to resolve short URL');
                            return;
                        }

                        const data = await response.json();
                        if (!data.originalUrl) {
                            console.warn('No original URL returned');
                            return;
                        }

                        this.customShortCode = shortMatch[2];
                        localStorage.setItem('customShortCode', shortMatch[2]);
                        urlToParse = new URL(data.originalUrl);
                    }

                    this.populateFormFromUrl(urlToParse);
                    const message = window.APP_TRANSLATIONS?.urlParsedSuccess || '已成功解析订阅链接配置';
                    this.notify(message, 'success');
                } catch (error) {
                    console.error('Error parsing subscription URL:', error);
                } finally {
                    this.parsingUrl = false;
                }
            },

            populateFormFromUrl(url) {
                const params = new URLSearchParams(url.search);
                const rawMode = params.get('clash_mode') || 'custom';
                this.clashMode = (rawMode === 'inline' || rawMode === 'smart') ? 'inline' : 'custom';

                const config = params.get('config');
                if (config) {
                    this.input = config;
                }

                const selectedRules = params.get('selectedRules');
                if (selectedRules) {
                    try {
                        const parsed = JSON.parse(selectedRules);
                        if (Array.isArray(parsed)) {
                            this.selectedRules = parsed;
                            this.selectedPredefinedRule = 'custom';
                        }
                    } catch (e) {
                        console.warn('Failed to parse selectedRules:', e);
                    }
                }

                const customRules = params.get('customRules');
                if (customRules) {
                    try {
                        const parsed = JSON.parse(customRules);
                        if (Array.isArray(parsed) && parsed.length > 0 && typeof window.dispatchEvent === 'function') {
                            window.dispatchEvent(new CustomEvent('restore-custom-rules', {
                                detail: { rules: parsed }
                            }));
                        }
                    } catch (e) {
                        console.warn('Failed to parse customRules:', e);
                    }
                }

                this.groupByCountry = params.get('group_by_country') === 'true';
                this.includeAutoSelect = params.get('include_auto_select') !== 'false';
                this.expandProviders = params.get('expand_providers') === 'true';
                this.dedupeNodes = params.get('dedupe') !== 'false';
                this.filterInfoNodes = params.has('filter_info_nodes') ? params.get('filter_info_nodes') === 'true' : false;
                this.excludeNodes = params.get('exclude') || '';
                this.nodeReplace = params.get('replace') || '';
                this.nodeRename = params.get('rename') || '';
                this.updateIntervalHours = params.get('update_interval') || '';
                this.rulesetMirror = params.get('ruleset_mirror') || 'gh-proxy';
                this.clientOnlyShortLink = params.get('client_only') === 'true';
                this.showExcludeEditor = Boolean(this.excludeNodes.trim());
                this.showNamingEditor = Boolean(this.nodeReplace.trim() || this.nodeRename.trim());
                this.enableClashUI = params.get('enable_clash_ui') === 'true';

                const externalController = params.get('external_controller');
                if (externalController) {
                    this.externalController = externalController;
                }

                const externalUiDownloadUrl = params.get('external_ui_download_url');
                if (externalUiDownloadUrl) {
                    this.externalUiDownloadUrl = externalUiDownloadUrl;
                }

                const ua = params.get('ua');
                this.customUA = ua || '';
                this.showGlobalFetchEditor = Boolean(this.customUA.trim());

                const configId = params.get('configId');
                if (configId) {
                    this.currentConfigId = configId;
                    this.updateConfigIdInUrl(configId);
                }

                if (selectedRules || customRules || this.groupByCountry || this.expandProviders || this.enableClashUI ||
                    externalController || externalUiDownloadUrl || configId || this.rulesetMirror !== 'gh-proxy') {
                    this.showAdvanced = true;
                }
            },

            getCurrentCustomRules() {
                try {
                    const el = typeof document !== 'undefined' ? document.querySelector('input[name="customRules"]') : null;
                    const parsed = el && el.value ? JSON.parse(el.value) : [];
                    return Array.isArray(parsed) ? parsed : [];
                } catch {
                    return [];
                }
            },

            captureWorkspaceState() {
                const rawRulesEl = typeof document !== 'undefined' ? document.getElementById('customRulesJson') : null;
                const rawCustomRulesJson = rawRulesEl && typeof rawRulesEl.value === 'string' ? rawRulesEl.value : '';
                return {
                    input: this.input || '',
                    config: {
                        clashMode: (this.clashMode === 'inline' || this.clashMode === 'smart') ? 'inline' : 'custom',
                        dedupeNodes: Boolean(this.dedupeNodes),
                        filterInfoNodes: Boolean(this.filterInfoNodes),
                        excludeNodes: this.excludeNodes || '',
                        nodeReplace: this.nodeReplace || '',
                        nodeRename: this.nodeRename || '',
                        updateIntervalHours: String(this.updateIntervalHours || '').trim(),
                        rulesetMirror: this.rulesetMirror || 'gh-proxy',
                        clientOnlyShortLink: Boolean(this.clientOnlyShortLink),
                        selectedRules: Array.isArray(this.selectedRules) ? [...this.selectedRules] : [],
                        selectedPredefinedRule: this.selectedPredefinedRule || 'balanced',
                        customRules: this.getCurrentCustomRules(),
                        ...(rawCustomRulesJson.trim() && rawCustomRulesJson.trim() !== '[]'
                            ? { customRulesJson: rawCustomRulesJson }
                            : {}),
                        groupByCountry: Boolean(this.groupByCountry),
                        includeAutoSelect: Boolean(this.includeAutoSelect),
                        expandProviders: Boolean(this.expandProviders),
                        enableClashUI: Boolean(this.enableClashUI),
                        externalController: this.externalController || '',
                        externalUiDownloadUrl: this.externalUiDownloadUrl || '',
                        customUA: this.customUA || '',
                        configType: this.configType || 'singbox',
                        configEditor: this.configEditor || '',
                        currentConfigId: this.currentConfigId || '',
                        customShortCode: this.customShortCode || ''
                    }
                };
            },

            applyWorkspaceState(state) {
                if (!state || typeof state !== 'object') return;
                const cfg = state.config && typeof state.config === 'object' ? state.config : {};
                this._restoringSnapshot = true;

                this.input = typeof state.input === 'string' ? state.input : '';
                this.clashMode = (cfg.clashMode === 'inline' || cfg.clashMode === 'smart') ? 'inline' : 'custom';
                this.dedupeNodes = cfg.dedupeNodes !== false;
                this.filterInfoNodes = Boolean(cfg.filterInfoNodes);
                this.excludeNodes = typeof cfg.excludeNodes === 'string' ? cfg.excludeNodes : '';
                this.nodeReplace = typeof cfg.nodeReplace === 'string' ? cfg.nodeReplace : '';
                this.nodeRename = typeof cfg.nodeRename === 'string' ? cfg.nodeRename : '';
                this.updateIntervalHours = typeof cfg.updateIntervalHours === 'string' ? cfg.updateIntervalHours : '';
                this.rulesetMirror = typeof cfg.rulesetMirror === 'string' && cfg.rulesetMirror ? cfg.rulesetMirror : 'gh-proxy';
                this.clientOnlyShortLink = Boolean(cfg.clientOnlyShortLink);
                this.showExcludeEditor = Boolean(this.excludeNodes.trim());
                this.showNamingEditor = Boolean(this.nodeReplace.trim() || this.nodeRename.trim());
                this.selectedPredefinedRule = typeof cfg.selectedPredefinedRule === 'string' ? cfg.selectedPredefinedRule : 'balanced';
                if (Array.isArray(cfg.selectedRules)) {
                    this.selectedRules = [...cfg.selectedRules];
                } else {
                    this.applyPredefinedRule();
                }
                this.groupByCountry = Boolean(cfg.groupByCountry);
                this.includeAutoSelect = cfg.includeAutoSelect !== false;
                this.expandProviders = Boolean(cfg.expandProviders);
                this.enableClashUI = Boolean(cfg.enableClashUI);
                this.externalController = typeof cfg.externalController === 'string' ? cfg.externalController : '';
                this.externalUiDownloadUrl = typeof cfg.externalUiDownloadUrl === 'string' ? cfg.externalUiDownloadUrl : '';
                this.customUA = typeof cfg.customUA === 'string' ? cfg.customUA : '';
                this.showGlobalFetchEditor = Boolean(this.customUA.trim());
                this.configType = ['singbox', 'clash', 'surge'].includes(cfg.configType) ? cfg.configType : 'singbox';
                if (typeof window !== 'undefined' && window.SubSinkerEditor) {
                    window.SubSinkerEditor.setConfigType('configEditor', this.configType);
                }
                this.configEditor = typeof cfg.configEditor === 'string' ? cfg.configEditor : '';
                this.currentConfigId = typeof cfg.currentConfigId === 'string' ? cfg.currentConfigId : '';
                this.customShortCode = typeof cfg.customShortCode === 'string' ? cfg.customShortCode : '';

                if (typeof localStorage !== 'undefined' && localStorage.setItem) {
                    localStorage.setItem('inputTextarea', this.input);
                    localStorage.setItem('subsinkerClashMode', this.clashMode);
                    localStorage.setItem('subsinkerDedupeNodes', this.dedupeNodes);
                    localStorage.setItem('subsinkerFilterInfoNodes', this.filterInfoNodes);
                    localStorage.setItem('subsinkerExcludeNodes', this.excludeNodes);
                    localStorage.setItem('subsinkerNodeReplace', this.nodeReplace);
                    localStorage.setItem('subsinkerNodeRename', this.nodeRename);
                    localStorage.setItem('subsinkerUpdateIntervalHours', this.updateIntervalHours);
                    localStorage.setItem('subsinkerRulesetMirror', this.rulesetMirror);
                    localStorage.setItem('subsinkerClientOnlyShortLink', this.clientOnlyShortLink);
                    localStorage.setItem('groupByCountry', this.groupByCountry);
                    localStorage.setItem('includeAutoSelect', this.includeAutoSelect);
                    localStorage.setItem('expandProviders', this.expandProviders);
                    localStorage.setItem('enableClashUI', this.enableClashUI);
                    localStorage.setItem('externalController', this.externalController);
                    localStorage.setItem('externalUiDownloadUrl', this.externalUiDownloadUrl);
                    localStorage.setItem('userAgent', this.customUA);
                    localStorage.setItem('configType', this.configType);
                    localStorage.setItem('configEditor', this.configEditor);
                    localStorage.setItem('customShortCode', this.customShortCode);
                }

                this._lastEffectiveInput = compactMixedInputWithLineMapLocal(this.input).compacted;
                this._lastEffectiveExclude = compactExcludeRulesLocal(this.excludeNodes);
                this._lastEffectiveBaseConfig = compactBaseConfigForCompareLocal(this.configEditor, this.configType);

                if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
                    window.dispatchEvent(new CustomEvent('restore-custom-rules', {
                        detail: {
                            rules: Array.isArray(cfg.customRules) ? cfg.customRules : [],
                            rawJson: typeof cfg.customRulesJson === 'string' ? cfg.customRulesJson : ''
                        }
                    }));
                }
                if (typeof window !== 'undefined' && window.location && window.history?.replaceState) {
                    this.updateConfigIdInUrl(this.currentConfigId || null);
                }

                const hasAdvancedConfig = this.clashMode === 'custom' && (
                    this.selectedPredefinedRule !== 'balanced'
                    || (Array.isArray(cfg.customRules) && cfg.customRules.length > 0)
                    || this.groupByCountry
                    || !this.includeAutoSelect
                    || this.expandProviders
                    || this.enableClashUI
                    || Boolean(this.configEditor)
                    || Boolean(this.currentConfigId)
                );
                if (hasAdvancedConfig) {
                    this.showAdvanced = true;
                }

                if (this.generatedLinks) {
                    this.linksStale = true;
                    this.shortenedLinks = null;
                }
                if (this.previewData) {
                    this.previewStale = true;
                }
                this.inspectedSourceIndex = 0;
                this.nodeDelayMap = {};
                this.validationMessage = '';

                if (typeof this.$nextTick === 'function') {
                    this.$nextTick(() => { this._restoringSnapshot = false; });
                } else {
                    this._restoringSnapshot = false;
                }
            },

            switchOutputTab(tab) {
                if (tab === 'preview') {
                    this.outputTab = 'preview';
                    this.previewPanelCollapsed = false;
                    if (!this.previewData && (this.input || '').trim() && !this.previewLoading) {
                        return this.previewNodes();
                    }
                    return Promise.resolve();
                }
                this.outputTab = 'links';
                if (!this.generatedLinks && (this.input || '').trim() && !this.loading) {
                    return this.handleFormSubmit();
                }
                return Promise.resolve();
            },

            getActiveOutputTab() {
                if (this.outputTab === 'preview' && this.previewData) return 'preview';
                if (this.outputTab === 'links' && this.generatedLinks) return 'links';
                return this.generatedLinks ? 'links' : 'preview';
            },

            markLinksStale() {
                this.syncWorkspaceBadge();
                if ((this.converterInput || '').trim()) {
                    this.scheduleOfflineConvert();
                }
                if (this._restoringSnapshot) return;
                if (this.generatedLinks) {
                    this.linksStale = true;
                    this.shortenedLinks = null;
                }
            },

            markPreviewStale() {
                if (this._restoringSnapshot) return;
                if (this.previewData) {
                    this.previewStale = true;
                }
            },

            scrollToOutput(targetId = 'workbench-output') {
                setTimeout(() => {
                    if (typeof document !== 'undefined') {
                        const target = document.getElementById(targetId) || document.getElementById('subscription-results');
                        if (target && typeof target.scrollIntoView === 'function') {
                            target.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                        }
                    }
                }, 60);
            },

            markSnapshotDirty() {
                if (!this.activeSnapshot || this._restoringSnapshot || this.activeSnapshot.dirty) return;
                this.activeSnapshot = { ...this.activeSnapshot, dirty: true };
            },

            loadLocalSnapshots() {
                try {
                    if (typeof localStorage === 'undefined' || !localStorage.getItem) return;
                    const raw = localStorage.getItem(LOCAL_SNAPSHOT_STORAGE_KEY);
                    if (!raw) {
                        this.localSnapshots = [];
                        return;
                    }
                    const parsed = JSON.parse(raw);
                    if (!Array.isArray(parsed)) {
                        this.localSnapshots = [];
                        return;
                    }
                    this.localSnapshots = parsed
                        .filter(item => item && typeof item === 'object' && item.id)
                        .sort((a, b) => (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0));
                } catch {
                    this.localSnapshots = [];
                }
                this.emitHistoryState();
            },

            emitHistoryState() {
                if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
                    window.dispatchEvent(new CustomEvent('subsinker:history-state', {
                        detail: {
                            count: this.getTotalSnapshotCount(),
                            restored: Boolean(this.activeSnapshot)
                        }
                    }));
                }
            },

            persistLocalSnapshots() {
                if (typeof localStorage === 'undefined' || !localStorage.setItem) return;
                let list = [...(this.localSnapshots || [])]
                    .sort((a, b) => (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0))
                    .slice(0, MAX_LOCAL_SNAPSHOTS);
                while (list.length > 0) {
                    try {
                        localStorage.setItem(LOCAL_SNAPSHOT_STORAGE_KEY, JSON.stringify(list));
                        this.localSnapshots = list;
                        this.emitHistoryState();
                        return;
                    } catch {
                        // Trim oldest local snapshots if browser localStorage quota is reached.
                        list = list.slice(0, Math.max(0, list.length - 2));
                    }
                }
                try {
                    localStorage.removeItem(LOCAL_SNAPSHOT_STORAGE_KEY);
                } catch { }
                this.localSnapshots = [];
                this.emitHistoryState();
            },

            async loadSyncedSnapshots(force = false) {
                if (typeof fetch !== 'function') return;
                if (!force && this._syncedSnapshotsLoaded) return;
                this.snapshotLoading = true;
                try {
                    const res = await fetch('/api/snapshots');
                    if (res.status === 503 || res.status === 501) {
                        this.snapshotSyncAvailable = false;
                        this.syncedSnapshots = [];
                        this._syncedSnapshotsLoaded = true;
                        this.emitHistoryState();
                        return;
                    }
                    if (res.status === 401 || !res.ok) return;
                    const data = await res.json();
                    this.snapshotSyncAvailable = data.synced !== false && data.syncAvailable !== false;
                    const items = Array.isArray(data.items) ? data.items : [];
                    this.syncedSnapshots = items.sort((a, b) => (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0));
                    this._syncedSnapshotsLoaded = true;
                    this.emitHistoryState();
                } catch {
                    // Keep existing snapshot state when offline.
                } finally {
                    this.snapshotLoading = false;
                }
            },

            async recordLocalPreviewSnapshot(preview = null) {
                const state = this.captureWorkspaceState();
                if (!state.input.trim()) return null;
                try {
                    const serialized = JSON.stringify(state);
                    const fingerprint = quickFingerprint(serialized);
                    const list = [...(this.localSnapshots || [])];
                    const existingIdx = list.findIndex(item => item.kind === 'preview' && item.fingerprint === fingerprint);
                    const sourceCount = Number(preview?.sources?.length) || this.getDetectedBadges().reduce((s, b) => s + (b.count || 1), 0);
                    const nodeCount = Number(preview?.nodeCount) || 0;
                    if (existingIdx === 0 && (!nodeCount || list[0].nodeCount === nodeCount)) {
                        return list[0];
                    }
                    const compressed = await compressLocalPayload(serialized);
                    const now = Date.now();
                    const dateKey = formatDateKey(now);
                    const summary = `节点体检 · ${state.config.clashMode === 'inline' ? '纯净节点池' : '自定义订阅'}${sourceCount > 0 ? ` · ${sourceCount} 源` : ''}${nodeCount > 0 ? ` · ${nodeCount} 节点` : ''}`;

                    let record;
                    if (existingIdx >= 0) {
                        record = {
                            ...list[existingIdx],
                            createdAt: now,
                            dateKey,
                            sourceCount: sourceCount || list[existingIdx].sourceCount || 0,
                            nodeCount: nodeCount || list[existingIdx].nodeCount || 0,
                            encoding: compressed.encoding,
                            rawBytes: compressed.rawBytes,
                            storedBytes: compressed.storedBytes,
                            savedRatio: compressed.savedRatio,
                            summary,
                            encodedPayload: compressed.encoded
                        };
                        list.splice(existingIdx, 1);
                        list.unshift(record);
                    } else {
                        record = {
                            id: `local_${dateKey.replace(/-/g, '')}_${Math.random().toString(36).slice(2, 10)}`,
                            createdAt: now,
                            dateKey,
                            scope: 'local',
                            kind: 'preview',
                            clashMode: state.config.clashMode,
                            linkTargets: [],
                            sourceCount,
                            nodeCount,
                            shortCode: '',
                            shortened: false,
                            fingerprint,
                            encoding: compressed.encoding,
                            rawBytes: compressed.rawBytes,
                            storedBytes: compressed.storedBytes,
                            savedRatio: compressed.savedRatio,
                            summary,
                            encodedPayload: compressed.encoded
                        };
                        list.unshift(record);
                    }
                    this.localSnapshots = list.slice(0, MAX_LOCAL_SNAPSHOTS);
                    this.persistLocalSnapshots();
                    return record;
                } catch {
                    return null;
                }
            },

            async recordConversionSnapshot(meta = {}) {
                const state = this.captureWorkspaceState();
                if (!state.input.trim()) return null;
                const linkTargets = Array.isArray(meta.linkTargets) && meta.linkTargets.length > 0
                    ? meta.linkTargets
                    : Object.keys(this.generatedLinks || {});
                if (linkTargets.length === 0) return null;

                const now = Date.now();
                const dateKey = formatDateKey(now);
                const sourceCount = Number(this.previewData?.sources?.length) || this.getDetectedBadges().reduce((s, b) => s + (b.count || 1), 0);
                const nodeCount = Number(meta.nodeCount) || Number(this.previewData?.nodeCount) || 0;
                const shortCode = typeof meta.shortCode === 'string'
                    ? meta.shortCode.trim()
                    : (this.shortenedLinks ? (this.customShortCode || '').trim() : '');
                const shortened = Boolean((meta.shortened || this.shortenedLinks) && shortCode);

                const sortedTargets = [...linkTargets].sort();
                const effectiveLinksKey = sortedTargets
                    .map((k) => `${k}:${(this.generatedLinks && this.generatedLinks[k]) || ''}`)
                    .join('|');
                const rawTextSig = quickFingerprint(`${state.input}\0${state.config.excludeNodes}\0${state.config.configEditor}\0${state.config.customRulesJson || ''}`);
                const conversionSignature = `${effectiveLinksKey}||short:${shortened ? shortCode : ''}||raw:${rawTextSig}`;
                if (conversionSignature && this._lastSyncedConversionSignature === conversionSignature) {
                    const existingSynced = (this.syncedSnapshots || [])[0];
                    if (existingSynced) return existingSynced;
                    const existingLocal = (this.localSnapshots || []).find(item => item.kind === 'convert');
                    if (existingLocal) return existingLocal;
                }
                if (conversionSignature && this._inFlightConversionSignature === conversionSignature && this._inFlightConversionPromise) {
                    return this._inFlightConversionPromise;
                }

                const runSync = async () => {
                    if (typeof fetch === 'function') {
                        try {
                            const res = await fetch('/api/snapshots', {
                                method: 'POST',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify({
                                    kind: 'convert',
                                    createdAt: now,
                                    dateKey,
                                    input: state.input,
                                    config: state.config,
                                    linkTargets,
                                    sourceCount,
                                    nodeCount,
                                    shortCode,
                                    shortened
                                })
                            });
                            if (res.ok) {
                                const data = await res.json();
                                if (data?.item) {
                                    this.snapshotSyncAvailable = true;
                                    this._lastSyncedConversionSignature = conversionSignature;
                                    const next = (this.syncedSnapshots || []).filter(item => item.id !== data.item.id);
                                    next.unshift(data.item);
                                    this.syncedSnapshots = next.sort((a, b) => (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0));
                                    this.emitHistoryState();
                                    return { handled: true, item: data.item };
                                }
                            } else if (res.status === 503 || res.status === 501) {
                                this.snapshotSyncAvailable = false;
                            } else if (res.status === 401) {
                                return { handled: true, item: null };
                            }
                        } catch {
                            // Fall back to local storage when backend sync is unreachable.
                        }
                    }
                    return { handled: false, item: null };
                };

                this._inFlightConversionSignature = conversionSignature;
                const syncPromise = (async () => {
                    try {
                        const synced = await runSync();
                        if (synced.handled) return synced.item;
                        return undefined;
                    } finally {
                        if (this._inFlightConversionSignature === conversionSignature) {
                            this._inFlightConversionSignature = '';
                            this._inFlightConversionPromise = null;
                        }
                    }
                })();
                this._inFlightConversionPromise = syncPromise;
                const syncOutcome = await syncPromise;
                if (syncOutcome !== undefined) {
                    return syncOutcome;
                }

                // Fallback when KV is unbound or offline: keep conversion snapshot locally so it is never lost.
                try {
                    const serialized = JSON.stringify(state);
                    const fingerprint = quickFingerprint(serialized);
                    const list = [...(this.localSnapshots || [])];
                    const existingIdx = list.findIndex(item => item.kind === 'convert' && item.fingerprint === fingerprint);
                    if (existingIdx === 0 && (shortCode || '') === (list[0].shortCode || '') && shortened === Boolean(list[0].shortened)) {
                        this._lastSyncedConversionSignature = conversionSignature;
                        return list[0];
                    }
                    const compressed = await compressLocalPayload(serialized);
                    const summary = `${state.config.clashMode === 'inline' ? '纯净节点池' : '自定义订阅'}${sourceCount > 0 ? ` · ${sourceCount} 源` : ''}${nodeCount > 0 ? ` · ${nodeCount} 节点` : ''}`;
                    let record;
                    if (existingIdx >= 0) {
                        record = {
                            ...list[existingIdx],
                            createdAt: now,
                            dateKey,
                            linkTargets,
                            sourceCount: sourceCount || list[existingIdx].sourceCount || 0,
                            nodeCount: nodeCount || list[existingIdx].nodeCount || 0,
                            shortCode: shortCode || list[existingIdx].shortCode || '',
                            shortened: shortened || list[existingIdx].shortened || false,
                            encoding: compressed.encoding,
                            rawBytes: compressed.rawBytes,
                            storedBytes: compressed.storedBytes,
                            savedRatio: compressed.savedRatio,
                            summary,
                            encodedPayload: compressed.encoded
                        };
                        list.splice(existingIdx, 1);
                        list.unshift(record);
                    } else {
                        record = {
                            id: `local_${dateKey.replace(/-/g, '')}_${Math.random().toString(36).slice(2, 10)}`,
                            createdAt: now,
                            dateKey,
                            scope: 'local',
                            kind: 'convert',
                            clashMode: state.config.clashMode,
                            linkTargets,
                            sourceCount,
                            nodeCount,
                            shortCode,
                            shortened,
                            fingerprint,
                            encoding: compressed.encoding,
                            rawBytes: compressed.rawBytes,
                            storedBytes: compressed.storedBytes,
                            savedRatio: compressed.savedRatio,
                            summary,
                            encodedPayload: compressed.encoded
                        };
                        list.unshift(record);
                    }
                    this.localSnapshots = list.slice(0, MAX_LOCAL_SNAPSHOTS);
                    this.persistLocalSnapshots();
                    this._lastSyncedConversionSignature = conversionSignature;
                    return record;
                } catch {
                    return null;
                }
            },

            getCombinedSnapshots() {
                const synced = Array.isArray(this.syncedSnapshots) ? this.syncedSnapshots : [];
                const local = Array.isArray(this.localSnapshots) ? this.localSnapshots : [];
                let merged;
                if (this.snapshotFilter === 'synced') {
                    merged = synced;
                } else if (this.snapshotFilter === 'local') {
                    merged = local;
                } else {
                    merged = [...synced, ...local];
                }
                return [...merged].sort((a, b) => (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0));
            },

            getSnapshotDateGroups() {
                const items = this.getCombinedSnapshots();
                const groups = [];
                const byDate = new Map();
                for (const item of items) {
                    const key = item.dateKey || formatDateKey(item.createdAt);
                    let group = byDate.get(key);
                    if (!group) {
                        group = { dateKey: key, items: [] };
                        byDate.set(key, group);
                        groups.push(group);
                    }
                    group.items.push(item);
                }
                return groups;
            },

            getTotalSnapshotCount() {
                return (this.syncedSnapshots?.length || 0) + (this.localSnapshots?.length || 0);
            },

            formatSnapshotTime(ts) {
                return formatTimeOnly(ts);
            },

            formatSnapshotDateTime(ts) {
                return formatDateTime(ts);
            },

            formatSnapshotCompression(snap) {
                if (!snap) return '';
                const stored = formatByteSize(snap.storedBytes || snap.rawBytes || 0);
                const ratioNum = Number(snap.savedRatio) || 0;
                const pct = ratioNum > 0 ? (ratioNum <= 1 ? Math.round(ratioNum * 100) : Math.round(ratioNum)) : 0;
                if (snap.encoding === 'gzip' && pct > 0) {
                    return `GZIP -${pct}% · ${stored}`;
                }
                return `${snap.encoding === 'gzip' ? 'GZIP' : 'RAW'} · ${stored}`;
            },

            async resolveSnapshotPayload(snap) {
                if (!snap || !snap.id) return null;
                if (snap.scope === 'local' && snap.encodedPayload) {
                    return decompressLocalPayload(snap.encodedPayload);
                }
                if (this._snapshotDetailCache && this._snapshotDetailCache[snap.id]) {
                    return this._snapshotDetailCache[snap.id];
                }
                const res = await fetch(`/api/snapshots/${encodeURIComponent(snap.id)}`);
                if (res.status === 401) {
                    this.notify('登录会话已过期，正在返回登录页…', 'error');
                    if (typeof window !== 'undefined' && window.location?.reload) {
                        setTimeout(() => window.location.reload(), 600);
                    }
                    return null;
                }
                if (!res.ok) {
                    throw new Error((await res.text()) || `HTTP ${res.status}`);
                }
                const data = await res.json();
                const payload = data?.payload;
                if (payload && typeof payload === 'object') {
                    if (!this._snapshotDetailCache) this._snapshotDetailCache = {};
                    this._snapshotDetailCache[snap.id] = payload;
                }
                return payload;
            },

            summarizePolicyDiff(curCfg = {}, nextCfg = {}) {
                const changes = [];
                const pushIfDiff = (label, aVal, bVal, fmt = (v) => String(v ?? '未设置')) => {
                    const fa = fmt(aVal);
                    const fb = fmt(bVal);
                    if (fa !== fb) changes.push({ label, before: fa, after: fb });
                };
                const fmtMode = (m) => (m === 'inline' || m === 'smart') ? '纯净节点池 (inline)' : '自定义多端 (custom)';
                const fmtBool = (b) => b ? '开启' : '关闭';
                const fmtStr = (s) => (s && String(s).trim()) ? String(s).trim() : '未设置';

                pushIfDiff('输出模式', curCfg.clashMode, nextCfg.clashMode, fmtMode);
                pushIfDiff('节点无损去重', curCfg.dedupeNodes !== false, nextCfg.dedupeNodes !== false, fmtBool);
                pushIfDiff('过滤提示节点', Boolean(curCfg.filterInfoNodes), Boolean(nextCfg.filterInfoNodes), fmtBool);
                pushIfDiff('全局排除规则', curCfg.excludeNodes, nextCfg.excludeNodes, fmtStr);
                pushIfDiff('全局名称替换', curCfg.nodeReplace, nextCfg.nodeReplace, fmtStr);
                pushIfDiff('重命名模板', curCfg.nodeRename, nextCfg.nodeRename, fmtStr);
                pushIfDiff('自动更新周期', curCfg.updateIntervalHours, nextCfg.updateIntervalHours, (v) => (v && String(v).trim()) ? `${String(v).trim()}h` : '默认');
                pushIfDiff('分流规则预设', curCfg.selectedPredefinedRule || 'balanced', nextCfg.selectedPredefinedRule || 'balanced', fmtStr);
                pushIfDiff('按地区自动分组', Boolean(curCfg.groupByCountry), Boolean(nextCfg.groupByCountry), fmtBool);
                pushIfDiff('内联展开订阅', Boolean(curCfg.expandProviders), Boolean(nextCfg.expandProviders), fmtBool);
                pushIfDiff('规则集镜像', curCfg.rulesetMirror || 'gh-proxy', nextCfg.rulesetMirror || 'gh-proxy', fmtStr);
                pushIfDiff('仅客户端 UA 拉取', Boolean(curCfg.clientOnlyShortLink), Boolean(nextCfg.clientOnlyShortLink), fmtBool);
                pushIfDiff('上游拉取 UA', curCfg.customUA, nextCfg.customUA, (v) => (v && String(v).trim()) ? String(v).trim() : 'clash.meta');
                pushIfDiff('固定短码', curCfg.customShortCode, nextCfg.customShortCode, fmtStr);
                pushIfDiff('自定义底包 ID', curCfg.currentConfigId, nextCfg.currentConfigId, fmtStr);
                return changes;
            },

            async previewSnapshotDiff(snap, isOverwriteGuard = false) {
                if (!snap || !snap.id) return false;
                try {
                    const payload = await this.resolveSnapshotPayload(snap);
                    if (!payload || typeof payload !== 'object') {
                        throw new Error('快照数据已损坏或不存在');
                    }
                    const current = this.captureWorkspaceState();
                    const inputDiff = this.computeLineDiff(current.input || '', payload.input || '', 3);
                    const baseDiff = this.computeLineDiff(current.config?.configEditor || '', payload.config?.configEditor || '', 3);
                    const policyChanges = this.summarizePolicyDiff(current.config || {}, payload.config || {});
                    const hasAnyDiff = inputDiff.hasChanges || baseDiff.hasChanges || policyChanges.length > 0;

                    this.diffModalKind = 'snapshot';
                    this.diffModalTitle = isOverwriteGuard
                        ? '还原历史记录前差异确认（防误覆盖当前草稿）'
                        : '当前工作区 vs 历史快照差异预览（只读）';
                    this.diffModalSubtitle = `当前工作区 → 历史记录 ${formatDateTime(snap.createdAt)}${snap.summary ? (' · ' + snap.summary) : ''}`;
                    this.diffModalConfirmLabel = hasAnyDiff ? '确认覆盖并还原此历史' : '直接标记为当前还原';
                    this.diffInputSection = { title: '输入源 (Input) 行级差异', ...inputDiff };
                    this.diffBaseConfigSection = baseDiff.hasChanges
                        ? { title: '自定义底包模板行级差异', ...baseDiff }
                        : null;
                    this.diffPolicyChanges = policyChanges;
                    this._pendingDiffSnapshot = snap;
                    this.diffModalOpen = true;
                    return true;
                } catch (error) {
                    this.notify(`读取历史快照差异失败：${error?.message || '未知错误'}`, 'error');
                    return false;
                }
            },

            async requestRestoreSnapshot(snap) {
                if (!snap || !snap.id) return false;
                const hasActiveContent = Boolean((this.input || '').trim() || (this.configEditor || '').trim());
                const isCleanSameSnapshot = Boolean(this.activeSnapshot && this.activeSnapshot.id === snap.id && !this.activeSnapshot.dirty);
                if (!hasActiveContent || isCleanSameSnapshot) {
                    return this.restoreSnapshot(snap);
                }
                try {
                    const payload = await this.resolveSnapshotPayload(snap);
                    if (!payload || typeof payload !== 'object') {
                        throw new Error('快照数据已损坏或不存在');
                    }
                    const current = this.captureWorkspaceState();
                    const inputDiff = this.computeLineDiff(current.input || '', payload.input || '', 3);
                    const baseDiff = this.computeLineDiff(current.config?.configEditor || '', payload.config?.configEditor || '', 3);
                    const policyChanges = this.summarizePolicyDiff(current.config || {}, payload.config || {});
                    if (!inputDiff.hasChanges && !baseDiff.hasChanges && policyChanges.length === 0) {
                        return this.restoreSnapshot(snap);
                    }
                    return this.previewSnapshotDiff(snap, true);
                } catch (error) {
                    this.notify(`还原操作历史失败：${error?.message || '未知错误'}`, 'error');
                    return false;
                }
            },

            async restoreSnapshot(snap) {
                if (!snap || !snap.id) return false;
                try {
                    const payload = await this.resolveSnapshotPayload(snap);
                    if (!payload || typeof payload !== 'object') {
                        throw new Error('快照数据已损坏或不存在');
                    }

                    if (!this.activeSnapshot) {
                        this.preSnapshotDraft = this.captureWorkspaceState();
                    }

                    this.applyWorkspaceState(payload);
                    this.activeSnapshot = {
                        id: snap.id,
                        createdAt: snap.createdAt,
                        dateKey: snap.dateKey || formatDateKey(snap.createdAt),
                        scope: snap.scope || 'synced',
                        kind: snap.kind || 'convert',
                        summary: snap.summary || '',
                        shortCode: snap.shortCode || '',
                        shortened: Boolean(snap.shortened),
                        encoding: snap.encoding || '',
                        savedRatio: Number(snap.savedRatio) || 0,
                        dirty: false
                    };
                    this.snapshotDrawerOpen = false;
                    this.emitHistoryState();
                    this.notify(`已还原 ${formatDateTime(snap.createdAt)} 历史记录（输入源与全部配置已恢复）`, 'success');
                    return true;
                } catch (error) {
                    this.notify(`还原操作历史失败：${error?.message || '未知错误'}`, 'error');
                    return false;
                }
            },

            adoptSnapshotForEditing() {
                this.activeSnapshot = null;
                this.preSnapshotDraft = null;
                this.emitHistoryState();
                this.notify('已采用此历史内容，可继续编辑并生成订阅', 'success');
            },

            exitSnapshotMode() {
                if (this.preSnapshotDraft) {
                    const draft = this.preSnapshotDraft;
                    this.preSnapshotDraft = null;
                    this.activeSnapshot = null;
                    this.applyWorkspaceState(draft);
                    this.emitHistoryState();
                    this.notify('已退出历史还原，恢复到还原前的工作区内容', 'info');
                    return;
                }
                this.activeSnapshot = null;
                this.preSnapshotDraft = null;
                this.emitHistoryState();
                this.notify('已退出历史还原状态', 'info');
            },

            restorePreSnapshotDraft() {
                this.exitSnapshotMode();
            },

            async deleteSnapshot(snap) {
                if (!snap || !snap.id) return false;
                if (snap.scope === 'local') {
                    this.localSnapshots = (this.localSnapshots || []).filter(item => item.id !== snap.id);
                    this.persistLocalSnapshots();
                } else {
                    try {
                        const res = await fetch(`/api/snapshots/${encodeURIComponent(snap.id)}`, {
                            method: 'DELETE',
                            headers: { 'Content-Type': 'application/json' }
                        });
                        if (!res.ok) {
                            throw new Error((await res.text()) || `HTTP ${res.status}`);
                        }
                        this.syncedSnapshots = (this.syncedSnapshots || []).filter(item => item.id !== snap.id);
                        if (this._snapshotDetailCache) {
                            delete this._snapshotDetailCache[snap.id];
                        }
                    } catch (error) {
                        this.notify(`删除云端历史失败：${error?.message || '未知错误'}`, 'error');
                        return false;
                    }
                }
                this._lastSyncedConversionSignature = '';
                if (this.activeSnapshot?.id === snap.id) {
                    this.activeSnapshot = null;
                    this.preSnapshotDraft = null;
                }
                this.emitHistoryState();
                this.notify('已删除该条操作历史', 'info');
                return true;
            },

            clearLocalSnapshots() {
                this.localSnapshots = [];
                this.persistLocalSnapshots();
                if (this.activeSnapshot?.scope === 'local') {
                    this.activeSnapshot = null;
                    this.preSnapshotDraft = null;
                }
                this.emitHistoryState();
                this.notify('已清空本机体检历史', 'info');
            },

            switchWorkspace(ws, pushHistory = true) {
                const next = (ws === 'converter' || ws === 'rules') ? ws : 'hub';
                this.activeWorkspace = next;
                if (next === 'rules') {
                    this.showAdvanced = true;
                }
                if (pushHistory && typeof window !== 'undefined' && window.history && typeof window.history.pushState === 'function') {
                    const nextPath = next === 'converter' ? '/converter' : (next === 'rules' ? '/rules' : '/');
                    const search = (window.location && window.location.search) || '';
                    if (window.location?.pathname !== nextPath) {
                        window.history.pushState({ workspace: next }, '', nextPath + search);
                    }
                }
                if (next === 'converter') {
                    this.syncConverterOutputEditorMode();
                    if ((this.converterInput || '').trim() && !(this.converterOutput || '').trim()) {
                        this.runOfflineConvert();
                    }
                }
                this.syncWorkspaceBadge();
                if (typeof window !== 'undefined' && window.SubSinkerEditor && typeof window.SubSinkerEditor.refreshAllMeasures === 'function') {
                    if (typeof requestAnimationFrame === 'function') {
                        requestAnimationFrame(() => window.SubSinkerEditor.refreshAllMeasures());
                    } else {
                        window.SubSinkerEditor.refreshAllMeasures();
                    }
                }
            },

            getRulesCustomizationCount() {
                let count = 0;
                if (!this.dedupeNodes || !this.filterInfoNodes) count += 1;
                if ((this.excludeNodes || '').trim()) count += 1;
                if ((this.nodeReplace || '').trim() || (this.nodeRename || '').trim()) count += 1;
                if ((this.updateIntervalHours || '').toString().trim()) count += 1;
                if ((this.customUA || '').trim()) count += 1;
                if (this.selectedPredefinedRule && this.selectedPredefinedRule !== 'balanced') count += 1;
                if (this.groupByCountry) count += 1;
                if (!this.includeAutoSelect) count += 1;
                if (this.expandProviders) count += 1;
                if (this.rulesetMirror && this.rulesetMirror !== 'gh-proxy') count += 1;
                if (this.clientOnlyShortLink) count += 1;
                if (this.currentConfigId || (this.configEditor && this.configEditor.trim())) count += 1;
                if (this.enableClashUI) count += 1;
                return count;
            },

            getActivePolicyPills() {
                const pills = [];
                if (this.clashMode === 'inline') {
                    pills.push('内置零规则透传');
                } else {
                    const ruleNameMap = { minimal: '极简规则', balanced: '均衡规则', comprehensive: '全量规则' };
                    const presetLabel = ruleNameMap[this.selectedPredefinedRule]
                        || `自定义分流 (${Array.isArray(this.selectedRules) ? this.selectedRules.length : 0})`;
                    pills.push(presetLabel);
                }
                pills.push(this.dedupeNodes ? '自动去重' : '保留重复');
                if (this.filterInfoNodes) pills.push('过滤流量提示');
                if ((this.excludeNodes || '').trim()) pills.push('排除词生效');
                if ((this.nodeReplace || '').trim()) pills.push('名称替换');
                if ((this.nodeRename || '').trim()) pills.push('变量重命名');
                if ((this.updateIntervalHours || '').toString().trim()) pills.push(`更新 ${String(this.updateIntervalHours).trim()}h`);
                if (this.groupByCountry && this.clashMode !== 'inline') pills.push('按国家分组');
                if (this.rulesetMirror && this.rulesetMirror !== 'gh-proxy' && this.clashMode !== 'inline') {
                    pills.push(`镜像: ${this.rulesetMirror === 'github' ? 'GitHub直连' : (this.rulesetMirror === 'jsdelivr' ? 'jsDelivr' : '自定义')}`);
                }
                if (this.clientOnlyShortLink) pills.push('短链防探测');
                if ((this.customUA || '').trim()) pills.push('全局UA覆盖');
                if (this.currentConfigId) pills.push(`底包 #${this.currentConfigId}`);
                return pills;
            },

            syncWorkspaceBadge() {
                if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
                    window.dispatchEvent(new CustomEvent('subsinker:workspace-sync', {
                        detail: {
                            workspace: this.activeWorkspace,
                            rulesCount: this.getRulesCustomizationCount()
                        }
                    }));
                }
            },

            getConverterTargetList() {
                return [
                    { id: 'clash-meta', label: 'Clash Meta', badge: 'Mihomo', ext: 'yaml', editorMode: 'config', editorConfigType: 'clash' },
                    { id: 'clash-legacy', label: 'Clash Legacy', badge: 'Premium', ext: 'yaml', editorMode: 'config', editorConfigType: 'clash' },
                    { id: 'singbox', label: 'Sing-Box', badge: '1.12 JSON', ext: 'json', editorMode: 'config', editorConfigType: 'singbox' },
                    { id: 'surge', label: 'Surge 5', badge: 'macOS/iOS', ext: 'conf', editorMode: 'config', editorConfigType: 'surge' },
                    { id: 'loon', label: 'Loon', badge: 'iOS', ext: 'conf', editorMode: 'config', editorConfigType: 'loon' },
                    { id: 'quanx', label: 'Quantumult X', badge: 'iOS', ext: 'conf', editorMode: 'config', editorConfigType: 'quanx' },
                    { id: 'surfboard', label: 'Surfboard', badge: 'Android', ext: 'conf', editorMode: 'config', editorConfigType: 'surfboard' },
                    { id: 'uri', label: 'URI 节点链接', badge: '通用', ext: 'txt', editorMode: 'mixed', editorConfigType: 'clash' },
                    { id: 'base64', label: 'Base64 订阅', badge: '通用', ext: 'txt', editorMode: 'mixed', editorConfigType: 'clash' }
                ];
            },

            getConverterTargetMeta(targetId = null) {
                const id = targetId || this.converterTarget || 'clash-meta';
                const list = this.getConverterTargetList();
                return list.find(item => item.id === id) || list[0];
            },

            syncConverterOutputEditorMode() {
                if (typeof window !== 'undefined' && window.SubSinkerEditor && typeof window.SubSinkerEditor.setMode === 'function') {
                    const meta = this.getConverterTargetMeta();
                    window.SubSinkerEditor.setMode('converterOutputEditor', meta.editorMode, meta.editorConfigType);
                }
            },

            async setConverterTarget(fmt, converterOverride = null) {
                if (!fmt) return;
                this.converterTarget = fmt;
                if (fmt !== 'uri' && fmt !== 'base64') {
                    this.converterPreviousConfigTarget = fmt;
                }
                if (typeof localStorage !== 'undefined' && localStorage.setItem) {
                    localStorage.setItem('subsinkerConverterTarget', fmt);
                }
                this.syncConverterOutputEditorMode();
                return this.runOfflineConvert(converterOverride);
            },

            async setConverterScope(scope, converterOverride = null) {
                const next = scope === 'nodes' ? 'nodes' : 'full';
                this.converterScope = next;
                if (typeof localStorage !== 'undefined' && localStorage.setItem) {
                    localStorage.setItem('subsinkerConverterScope', next);
                }
                return this.runOfflineConvert(converterOverride);
            },

            scheduleOfflineConvert() {
                if (this.converterDebounceTimer) {
                    clearTimeout(this.converterDebounceTimer);
                    this.converterDebounceTimer = null;
                }
                if (!(this.converterInput || '').trim()) {
                    this.converterOutput = '';
                    this.converterSkippedExpanded = false;
                    this.converterStats = {
                        ok: false,
                        detectedFormat: '等待输入',
                        totalParsed: 0,
                        exportedCount: 0,
                        remoteUrlCount: 0,
                        skippedNodes: []
                    };
                    return;
                }
                this.converterDebounceTimer = setTimeout(() => {
                    this.runOfflineConvert();
                }, 110);
            },

            async runOfflineConvert(converterOverride = null) {
                const raw = typeof this.converterInput === 'string' ? this.converterInput : '';
                if (!raw.trim()) {
                    this.converterOutput = '';
                    this.converterSkippedExpanded = false;
                    this.converterStats = {
                        ok: false,
                        detectedFormat: '等待输入',
                        totalParsed: 0,
                        exportedCount: 0,
                        remoteUrlCount: 0,
                        skippedNodes: []
                    };
                    return this.converterStats;
                }
                const engine = converterOverride || (typeof window !== 'undefined' ? window.SubSinkerConverter : null);
                if (!engine || typeof engine.convert !== 'function') {
                    this.converterOutput = '# 离线转换引擎正在加载中，请稍候…';
                    return null;
                }
                this.converterRunning = true;
                try {
                    const res = await engine.convert(raw, {
                        targetFormat: this.converterTarget,
                        outputScope: this.converterScope,
                        dedupe: this.dedupeNodes,
                        filterInfoNodes: this.filterInfoNodes,
                        exclude: this.excludeNodes,
                        replace: this.nodeReplace,
                        rename: this.nodeRename,
                        groupByCountry: this.groupByCountry,
                        includeAutoSelect: this.includeAutoSelect,
                        rulesetMirror: this.rulesetMirror,
                        selectedRules: this.selectedRules
                    });
                    this.converterOutput = res.output || '';
                    const skipped = Array.isArray(res.skippedNodes) ? res.skippedNodes : [];
                    if (skipped.length === 0) {
                        this.converterSkippedExpanded = false;
                    }
                    this.converterStats = {
                        ok: Boolean(res.ok),
                        detectedFormat: res.detectedFormat || '等待输入',
                        totalParsed: Number(res.totalParsed) || 0,
                        exportedCount: Number(res.exportedCount) || 0,
                        remoteUrlCount: Number(res.remoteUrlCount) || 0,
                        skippedNodes: skipped
                    };
                    return res;
                } catch (err) {
                    this.converterOutput = `# 离线转换异常：${err?.message || '未知错误'}`;
                    this.converterStats = {
                        ok: false,
                        detectedFormat: '解析异常',
                        totalParsed: 0,
                        exportedCount: 0,
                        remoteUrlCount: 0,
                        skippedNodes: []
                    };
                    return null;
                } finally {
                    this.converterRunning = false;
                }
            },

            async swapConverterDirection(converterOverride = null) {
                const currentOut = (this.converterOutput || '').trim();
                const isUriTarget = this.converterTarget === 'uri' || this.converterTarget === 'base64';
                const nextTarget = isUriTarget
                    ? (this.converterPreviousConfigTarget || 'clash-meta')
                    : 'uri';
                if (!isUriTarget) {
                    this.converterPreviousConfigTarget = this.converterTarget;
                }
                if (currentOut && !currentOut.startsWith('# 离线转换') && !currentOut.startsWith('# 未识别') && !currentOut.startsWith('; 未识别')) {
                    this.converterInput = currentOut;
                }
                if (this.converterDebounceTimer) {
                    clearTimeout(this.converterDebounceTimer);
                    this.converterDebounceTimer = null;
                }
                this.converterTarget = nextTarget;
                if (typeof localStorage !== 'undefined' && localStorage.setItem) {
                    localStorage.setItem('subsinkerConverterTarget', nextTarget);
                }
                this.syncConverterOutputEditorMode();
                return this.runOfflineConvert(converterOverride);
            },

            async importFromAggregatorToConverter(converterOverride = null) {
                const activeNodes = Array.isArray(this.previewData?.nodes) ? this.previewData.nodes : [];
                if (activeNodes.length > 0 && !this.previewData?.isScopedPreview) {
                    const pieces = [];
                    const yamlItems = [];
                    for (const nd of activeNodes) {
                        const detail = formatNodeDetailFromPayloadLocal(nd, this.input);
                        if (detail?.formats?.uri) {
                            pieces.push(detail.formats.uri.trim());
                        } else if (nd?.nodePayload?.clashObj) {
                            yamlItems.push({ ...nd.nodePayload.clashObj, name: detail.name });
                        } else if (detail?.formats?.raw) {
                            pieces.push(detail.formats.raw.trim());
                        }
                    }
                    if (yamlItems.length > 0) {
                        const dumped = dumpClashYamlObjLocal({ proxies: yamlItems });
                        if (dumped) pieces.push(dumped.trim());
                    }
                    const joined = pieces.filter(Boolean).join('\n');
                    if (joined) {
                        if (this.converterDebounceTimer) {
                            clearTimeout(this.converterDebounceTimer);
                            this.converterDebounceTimer = null;
                        }
                        this.converterInput = joined;
                        this.switchWorkspace('converter');
                        await this.runOfflineConvert(converterOverride);
                        this.notify(`已从体检内存池零请求导入 ${activeNodes.length} 个节点`, 'success');
                        return { ok: true, source: 'previewCache', count: activeNodes.length };
                    }
                }
                const rawAggregator = (this.input || '').trim();
                if (rawAggregator) {
                    if (this.converterDebounceTimer) {
                        clearTimeout(this.converterDebounceTimer);
                        this.converterDebounceTimer = null;
                    }
                    this.converterInput = this.input;
                    this.switchWorkspace('converter');
                    await this.runOfflineConvert(converterOverride);
                    this.notify('已将订阅聚合输入内容同步至离线格式互转', 'success');
                    return { ok: true, source: 'input', count: this.converterStats.totalParsed };
                }
                this.notify('订阅聚合暂无可导入内容，请先输入节点或运行体检', 'info');
                return { ok: false, source: 'empty', count: 0 };
            },

            async sendConverterToAggregator(converterOverride = null) {
                const raw = (this.converterInput || '').trim();
                if (!raw) {
                    this.notify('请先在格式互转中输入节点或配置文件', 'info');
                    return { ok: false };
                }
                let payloadToSend = raw;
                const engine = converterOverride || (typeof window !== 'undefined' ? window.SubSinkerConverter : null);
                if (this.converterTarget === 'uri' && (this.converterOutput || '').trim() && this.converterStats?.ok) {
                    payloadToSend = this.converterOutput.trim();
                } else if (engine && typeof engine.convert === 'function') {
                    const uriRes = await engine.convert(raw, {
                        targetFormat: 'uri',
                        outputScope: 'nodes',
                        dedupe: this.dedupeNodes,
                        filterInfoNodes: this.filterInfoNodes,
                        exclude: this.excludeNodes
                    });
                    if (uriRes?.ok && (uriRes.output || '').trim()) {
                        payloadToSend = uriRes.output.trim();
                    }
                }
                this.input = payloadToSend;
                this.switchWorkspace('hub');
                this.notify('已送回「订阅聚合」，可一键体检或生成固定短链', 'success');
                return { ok: true, payload: payloadToSend };
            },

            async fillConverterDemo(converterOverride = null) {
                const sep = ':' + '//';
                const demoLines = [
                    '# 示例多协议混合节点（纯浏览器本地转换，零网络请求）',
                    'vless' + sep + 'b8f19c1a-4c32-4e7b-9d11-3a2b1c0d9e8f@198.51.100.11:443?encryption=none&flow=xtls-rprx-vision&security=reality&sni=cdn-edge&fp=chrome&pbk=c29tZXB1YmxpY2tleXZhbHVlMTIzNDU2Nzg5MDEyMzQ&sid=6ba85179e30d4fc2&type=tcp#JP_Tokyo_Reality_01',
                    'hysteria2' + sep + 'demo-pass-2026@198.51.100.22:8443?sni=hk-bgp-node&insecure=0#HK_BGP_Hy2',
                    'trojan' + sep + 'trojan-secret-key@198.51.100.33:443?security=tls&sni=sg-core-node&type=ws&path=%2Fws#SG_Core_Trojan',
                    'ss' + sep + 'YWVzLTI1Ni1nY206c3MtcGFzc3dvcmQtMjAyNg@198.51.100.44:8388#US_LAX_SS'
                ];
                if (this.converterDebounceTimer) {
                    clearTimeout(this.converterDebounceTimer);
                    this.converterDebounceTimer = null;
                }
                this.converterInput = demoLines.join('\n');
                return this.runOfflineConvert(converterOverride);
            },

            clearConverter() {
                if (this.converterDebounceTimer) {
                    clearTimeout(this.converterDebounceTimer);
                    this.converterDebounceTimer = null;
                }
                this.converterInput = '';
                this.converterOutput = '';
                this.converterSkippedExpanded = false;
                this.converterStats = {
                    ok: false,
                    detectedFormat: '等待输入',
                    totalParsed: 0,
                    exportedCount: 0,
                    remoteUrlCount: 0,
                    skippedNodes: []
                };
            },

            async copyConverterOutput() {
                const text = (this.converterOutput || '').trim();
                if (!text) {
                    this.notify('暂无可复制的转换结果', 'info');
                    return false;
                }
                if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
                    await navigator.clipboard.writeText(text);
                }
                this.notify('已复制转换结果到剪贴板', 'success');
                return true;
            },

            downloadConverterOutput() {
                const text = (this.converterOutput || '').trim();
                if (!text || typeof Blob === 'undefined' || typeof URL === 'undefined' || typeof document === 'undefined') {
                    this.notify('暂无可下载的转换结果', 'info');
                    return false;
                }
                const meta = this.getConverterTargetMeta();
                const blob = new Blob([this.converterOutput], { type: 'text/plain;charset=utf-8' });
                const blobUrl = URL.createObjectURL(blob);
                const link = document.createElement('a');
                link.href = blobUrl;
                link.download = `subsinker-${meta.id}.${meta.ext}`;
                document.body.appendChild(link);
                link.click();
                document.body.removeChild(link);
                setTimeout(() => URL.revokeObjectURL(blobUrl), 500);
                this.notify(`已离线导出 subsinker-${meta.id}.${meta.ext}`, 'success');
                return true;
            }
        }
    }
};
