export const formLogicFn = (t) => {
    window.formData = function () {
        // Inline parseSurgeConfigInput as arrow functions so toString() remains browser-safe without esbuild __name helpers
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
            const lines = content.split(/\r?\n/);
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
            const trimmed = content.trim();
            if (!trimmed) throw new Error('Config content is empty');
            try {
                return { configObject: JSON.parse(trimmed), convertedFromIni: false };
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
            const text = (rawInput || '').trim();
            if (!text) return [];
            const counts = new Map();
            const bump = (label, count = 1) => counts.set(label, (counts.get(label) || 0) + count);

            if (text.startsWith('{') && text.includes('"outbounds"')) {
                bump('Sing-Box JSON');
                return Array.from(counts, ([label, count]) => ({ label, count }));
            }
            if (/^\s*\[Proxy\]/im.test(text)) {
                bump('Surge INI');
                return Array.from(counts, ([label, count]) => ({ label, count }));
            }

            const lines = text.split(/\r?\n/);
            let inYaml = false;
            for (const rawLine of lines) {
                const line = rawLine.trim();
                if (!line || line.startsWith('#') || line.startsWith('//') || line.startsWith(';')) continue;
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
                if (/^[^=#;{\[\r\n]+=\s*(ss|shadowsocks|vmess|trojan|tuic|hysteria2|hy2|socks5|socks5-tls|http|https|snell)\s*,/i.test(line)) {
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

        return {
            input: '',
            clashMode: 'standard',
            validationMessage: '',
            showAdvanced: false,
            activeTab: 'rules',
            accordionSections: {
                rules: true,
                customRules: false,
                general: false,
                baseConfig: false,
                ua: false
            },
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
            loading: false,
            previewLoading: false,
            previewData: null,
            showPreviewNodesTable: false,
            nodeSearchQuery: '',
            selectedSourceFilter: 0,
            generatedLinks: null,
            shortenedLinks: null,
            shortening: false,
            customShortCode: '',
            parsingUrl: false,
            parseDebounceTimer: null,
            toastMessage: '',
            toastType: 'info',
            toastTimer: null,
            qrModalOpen: false,
            qrModalTitle: '',
            qrModalFieldKey: 'clash',
            qrModalBaseUrl: '',
            qrModalMode: 'raw',
            qrModalUrl: '',
            qrSvgHtml: '',
            localClashModalOpen: false,
            localClashApiUrl: 'http://127.0.0.1:9090',
            localClashSecret: '',
            localClashConnected: false,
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
                const savedMode = localStorage.getItem('clashMode') || 'standard';
                this.clashMode = savedMode === 'smart' ? 'inline' : savedMode;
                this.showAdvanced = localStorage.getItem('advancedToggle') === 'true';
                this.groupByCountry = localStorage.getItem('groupByCountry') === 'true';
                this.includeAutoSelect = localStorage.getItem('includeAutoSelect') !== 'false';
                this.expandProviders = localStorage.getItem('expandProviders') === 'true';
                this.enableClashUI = localStorage.getItem('enableClashUI') === 'true';
                this.externalController = localStorage.getItem('externalController') || '';
                this.externalUiDownloadUrl = localStorage.getItem('externalUiDownloadUrl') || '';
                this.customUA = localStorage.getItem('userAgent') || '';
                this.configEditor = localStorage.getItem('configEditor') || '';
                this.configType = localStorage.getItem('configType') || 'singbox';
                this.customShortCode = localStorage.getItem('customShortCode') || '';
                this.localClashApiUrl = localStorage.getItem('xukerLocalClashApi') || 'http://127.0.0.1:9090';
                this.localClashSecret = localStorage.getItem('xukerLocalClashSecret') || '';
                const initialUrlParams = new URLSearchParams(window.location.search);
                this.currentConfigId = initialUrlParams.get('configId') || '';

                const savedAccordion = localStorage.getItem('accordionSections');
                if (savedAccordion) {
                    try {
                        this.accordionSections = JSON.parse(savedAccordion);
                    } catch (e) { }
                }

                this.applyPredefinedRule();

                this.$watch('input', val => {
                    this.generatedLinks = null;
                    this.shortenedLinks = null;
                    this.previewData = null;
                    this.nodeDelayMap = {};
                    this.validationMessage = '';
                    localStorage.setItem('inputTextarea', val);
                    this.handleInputChange(val);
                });
                this.$watch('showAdvanced', val => localStorage.setItem('advancedToggle', val));
                this.$watch('clashMode', val => {
                    localStorage.setItem('clashMode', val);
                    this.generatedLinks = null;
                    this.shortenedLinks = null;
                    this.previewData = null;
                    this.nodeDelayMap = {};
                    this.validationMessage = '';
                });
                this.$watch('groupByCountry', val => localStorage.setItem('groupByCountry', val));
                this.$watch('includeAutoSelect', val => localStorage.setItem('includeAutoSelect', val));
                this.$watch('expandProviders', val => localStorage.setItem('expandProviders', val));
                this.$watch('enableClashUI', val => localStorage.setItem('enableClashUI', val));
                this.$watch('externalController', val => localStorage.setItem('externalController', val));
                this.$watch('externalUiDownloadUrl', val => localStorage.setItem('externalUiDownloadUrl', val));
                this.$watch('customUA', val => localStorage.setItem('userAgent', val));
                this.$watch('configEditor', val => {
                    localStorage.setItem('configEditor', val);
                    this.resetConfigValidation();
                });
                this.$watch('configType', val => {
                    localStorage.setItem('configType', val);
                    this.resetConfigValidation();
                });
                this.$watch('customShortCode', val => localStorage.setItem('customShortCode', val));
                this.$watch('accordionSections', val => localStorage.setItem('accordionSections', JSON.stringify(val)), { deep: true });
            },

            notify(message, type = 'info') {
                if (!message) return;
                this.toastMessage = message;
                this.toastType = type;
                if (this.toastTimer) clearTimeout(this.toastTimer);
                this.toastTimer = setTimeout(() => {
                    this.toastMessage = '';
                }, 3200);
            },

            getDetectedBadges() {
                return detectSourcesLocal(this.input);
            },

            highlightInput(rawInput) {
                const text = rawInput || '';
                if (!text) return '';
                const esc = (s) => s
                    .replace(/&/g, '&amp;')
                    .replace(/</g, '&lt;')
                    .replace(/>/g, '&gt;');
                const schemeRe = new RegExp('^(\\s*)([a-z][a-z0-9+.-]*:' + '//)(.*)$', 'i');
                const lines = text.split('\n');
                const highlighted = lines.map((rawLine) => {
                    const trimmed = rawLine.trim();
                    if (!trimmed) return esc(rawLine);
                    if (trimmed.startsWith('#') || trimmed.startsWith('//') || trimmed.startsWith(';')) {
                        return `<span class="text-slate-400 dark:text-slate-500 italic">${esc(rawLine)}</span>`;
                    }
                    const schemeMatch = rawLine.match(schemeRe);
                    if (schemeMatch) {
                        const [, lead, scheme, rest] = schemeMatch;
                        const s = scheme.toLowerCase();
                        if (s === ('http:' + '//') || s === ('https:' + '//')) {
                            return `${esc(lead)}<span class="text-sky-600 dark:text-sky-400 font-semibold">${esc(scheme)}</span><span class="text-sky-700 dark:text-sky-300">${esc(rest)}</span>`;
                        }
                        const hashIdx = rest.lastIndexOf('#');
                        if (hashIdx >= 0) {
                            const body = rest.slice(0, hashIdx);
                            const frag = rest.slice(hashIdx);
                            return `${esc(lead)}<span class="text-emerald-600 dark:text-emerald-400 font-semibold">${esc(scheme)}</span><span class="text-slate-700 dark:text-slate-200">${esc(body)}</span><span class="text-amber-600 dark:text-amber-400 font-medium">${esc(frag)}</span>`;
                        }
                        return `${esc(lead)}<span class="text-emerald-600 dark:text-emerald-400 font-semibold">${esc(scheme)}</span><span class="text-slate-700 dark:text-slate-200">${esc(rest)}</span>`;
                    }
                    const surgeMatch = rawLine.match(/^(\s*[^=#;{\[\r\n]+)(=)(\s*(?:ss|shadowsocks|vmess|trojan|tuic|hysteria2|hy2|socks5|socks5-tls|http|https|snell)\s*,.*)$/i);
                    if (surgeMatch) {
                        const [, namePart, eq, restPart] = surgeMatch;
                        return `<span class="text-amber-600 dark:text-amber-400 font-medium">${esc(namePart)}</span><span class="text-slate-400">${eq}</span><span class="text-indigo-600 dark:text-indigo-400">${esc(restPart)}</span>`;
                    }
                    if (/^(\s*)(?:-\s*\{.*\}|\{.*\}),?\s*$/.test(rawLine) || /^(proxies\s*:|-\s+(?:name|type|server)\s*:)/i.test(trimmed)) {
                        return `<span class="text-violet-600 dark:text-violet-400">${esc(rawLine)}</span>`;
                    }
                    if (/^[A-Za-z0-9+/_-]{20,}={0,2}$/.test(trimmed)) {
                        return `<span class="text-cyan-700 dark:text-cyan-400">${esc(rawLine)}</span>`;
                    }
                    return `<span class="text-slate-800 dark:text-slate-200">${esc(rawLine)}</span>`;
                }).join('\n');
                return text.endsWith('\n') ? `${highlighted}\n` : highlighted;
            },

            fillDemoNodes() {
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
                    '# 远程订阅：可直接每行粘贴真实 https:// 机场订阅链接，与下方全协议手工节点自由混贴',
                    u('vless', `${uuid}@${host}:443?encryption=none&security=reality&pbk=demoPublicKey123&sid=01&fp=chrome&flow=xtls-rprx-vision&type=tcp&sni=${host}#${encodeURIComponent('🇯🇵 东京 DMIT-VLESS-Reality')}`),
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
                    `- { name: "🇭🇰 香港 内联YAML-Snell", type: snell, server: ${host}, port: 6160, psk: demo-snell-psk, version: 4 }`,
                    `{"tag": "🇦🇺 悉尼 内联JSON-SOCKS5", "type": "socks", "server": "${host}", "server_port": 1085, "username": "demo", "password": "secret"}`,
                    `🇮🇳 孟买 内联Surge-Trojan = trojan, ${host}, 443, password=demo-surge-pass, sni=${host}`
                ];
                this.input = samples.join('\n');
                this.notify('已填入全协议与异构格式完整示例（17 个节点，均保持原始节点名称）', 'success');
            },

            cleanAndDedupeInput() {
                if (!this.input || !this.input.trim()) return;
                const lines = this.input.split(/\r?\n/);
                const seenUris = new Set();
                const cleaned = [];
                let removed = 0;
                for (const raw of lines) {
                    const trimmed = raw.trim();
                    if (!trimmed) {
                        removed++;
                        continue;
                    }
                    if (/^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed)) {
                        if (seenUris.has(trimmed)) {
                            removed++;
                            continue;
                        }
                        seenUris.add(trimmed);
                        cleaned.push(trimmed);
                    } else {
                        cleaned.push(raw.replace(/\s+$/, ''));
                    }
                }
                this.input = cleaned.join('\n');
                this.notify(removed > 0 ? `已清理并去重 ${removed} 行冗余内容` : '输入格式已整洁，无重复链接', 'success');
            },

            async previewNodes(preserveTableState = false) {
                if (!this.input || !this.input.trim()) return;
                this.previewLoading = true;
                try {
                    const response = await fetch('/api/preview', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                            config: this.input,
                            mode: this.clashMode,
                            ua: this.customUA
                        })
                    });
                    if (!response.ok) {
                        throw new Error(await response.text());
                    }
                    this.previewData = await response.json();
                    if (!preserveTableState) {
                        this.showPreviewNodesTable = false;
                        this.nodeSearchQuery = '';
                        this.selectedSourceFilter = 0;
                    }
                } catch (error) {
                    this.validationMessage = error?.message || '预览失败';
                    this.notify(this.validationMessage, 'error');
                } finally {
                    this.previewLoading = false;
                }
            },

            getSourceSnippet(src) {
                if (!src || !this.input) return '';
                const lines = this.input.split(/\r?\n/);
                const rawLine = (lines[(src.startLine || 1) - 1] || '').trim();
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
                const hashIdx = rawLine.lastIndexOf('#');
                if (hashIdx > 0 && hashIdx < rawLine.length - 1) {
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
                        (node.region || '').toLowerCase().includes(q)
                    );
                });
            },

            removeLineRanges(ranges, successMessage, preserveTableState = false) {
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
                const nextLines = lines.filter((_, idx) => !dropSet.has(idx + 1));
                this.input = nextLines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
                this.selectedSourceFilter = 0;
                this.notify(successMessage || `已精准移除 ${dropSet.size} 行失效配置`, 'success');
                if (this.input.trim() && typeof fetch === 'function') {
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

            removeSingleSource(src) {
                if (!src || !src.startLine) return;
                const label = this.getSourceSnippet(src) || `来源 #${src.index}`;
                this.removeLineRanges(
                    [{ startLine: src.startLine, endLine: src.endLine }],
                    `已从输入源移除「${label}」`
                );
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
                if (fieldKey === 'clash') {
                    if (variant === 'mihomo') return 'mihomo://install-config?url=';
                    if (variant === 'flclash') return 'flclash://install-config?url=';
                    return 'clash://install-config?url=';
                }
                if (fieldKey === 'singbox') return 'sing-box://import-remote-profile?url=';
                if (fieldKey === 'surge') return 'surge:///install-config?url=';
                return '';
            },

            async ensureBestLinkForField(fieldKey) {
                if (this.shortenedLinks && this.shortenedLinks[fieldKey]) {
                    return this.shortenedLinks[fieldKey];
                }
                const rawUrl = this.generatedLinks ? this.generatedLinks[fieldKey] : '';
                if (!rawUrl) return '';
                if (!this.shortenedLinks && !this.shortening) {
                    try {
                        await this.shortenLinks(true);
                    } catch {
                        // Fall back to rawUrl when KV shortener is unavailable.
                    }
                }
                return (this.shortenedLinks && this.shortenedLinks[fieldKey]) || rawUrl;
            },

            async importToClient(fieldKey, variant = '') {
                const targetUrl = await this.ensureBestLinkForField(fieldKey);
                if (!targetUrl) return;
                const schemePrefix = this.getClientSchemePrefix(fieldKey, variant);
                if (!schemePrefix) return;
                const profileName = (this.customShortCode || 'Xuker').trim();
                const nameParam = fieldKey === 'clash' ? `&name=${encodeURIComponent(profileName)}` : '';
                const deepLink = `${schemePrefix}${encodeURIComponent(targetUrl)}${nameParam}`;
                if (typeof window !== 'undefined' && window.location) {
                    window.location.href = deepLink;
                }
                this.notify('正在唤起本地客户端导入订阅…', 'success');
            },

            renderQrPayloadSvg(payload) {
                if (!payload) return '';
                if (typeof window !== 'undefined' && typeof window.qrcode === 'function' && payload.length <= 900) {
                    try {
                        const qr = window.qrcode(0, payload.length > 220 ? 'L' : 'M');
                        qr.addData(payload);
                        qr.make();
                        return qr.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
                    } catch {
                        // Fall through to full V1-V40 offline SVG encoder.
                    }
                }
                return buildOfflineQrSvg(payload);
            },

            updateQrModalMode(mode) {
                this.qrModalMode = mode;
                const baseUrl = this.qrModalBaseUrl;
                if (!baseUrl) return;
                let finalPayload = baseUrl;
                if (mode !== 'raw') {
                    const prefix = this.getClientSchemePrefix(this.qrModalFieldKey, mode === 'scheme' ? '' : mode);
                    if (prefix) {
                        const profileName = (this.customShortCode || 'Xuker').trim();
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
                this.qrModalTitle = title;
                this.qrModalFieldKey = fieldKey;
                this.qrModalBaseUrl = baseUrl;
                this.qrModalOpen = true;
                this.updateQrModalMode('raw');
            },

            downloadQrSvg() {
                if (!this.qrSvgHtml) return;
                const blob = new Blob([this.qrSvgHtml], { type: 'image/svg+xml;charset=utf-8' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = `xuker-${this.qrModalFieldKey || 'sub'}-qr.svg`;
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
                    localStorage.setItem('xukerLocalClashApi', raw);
                    localStorage.setItem('xukerLocalClashSecret', this.localClashSecret || '');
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
                    if (!this.generatedLinks) {
                        await this.submitForm();
                    }
                    const clashUrl = this.generatedLinks?.clash;
                    if (!clashUrl) throw new Error('未能生成 Clash 订阅地址');
                    const yamlRes = await fetch(clashUrl);
                    if (!yamlRes.ok) throw new Error(`拉取聚合 YAML 失败 (HTTP ${yamlRes.status})`);
                    const yamlPayload = await yamlRes.text();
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
                const nodes = this.previewData?.nodes || [];
                if (!nodes.length) return;
                this.localClashProbing = true;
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
                        this.localClashModalOpen = true;
                        throw new Error('本地 Clash 尚未加载当前节点池，请先在弹窗中导入订阅或点击「直推热加载」后再测活');
                    }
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

            getDeadRemovableNodes() {
                const nodes = this.previewData?.nodes || [];
                return nodes.filter(n => n.removableSingle && n.startLine && this.nodeDelayMap[n.name] === -1);
            },

            removeDeadProbedNodes() {
                const deadNodes = this.getDeadRemovableNodes();
                if (!deadNodes.length) return;
                this.removeLineRanges(
                    deadNodes.map(n => ({ startLine: n.startLine, endLine: n.endLine })),
                    `已一键剔除 ${deadNodes.length} 个本机实测超时的手工死节点`,
                    true
                );
                this.nodeDelayMap = {};
            },

            toggleAccordion(section) {
                this.accordionSections[section] = !this.accordionSections[section];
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

            async saveBaseConfig() {
                const content = (this.configEditor || '').trim();
                if (!content) {
                    const msg = this.configContentRequiredText || window.APP_TRANSLATIONS.configContentRequired;
                    this.notify(msg, 'error');
                    if (!window.document && typeof alert === 'function') alert(msg);
                    return;
                }

                let payloadContent = this.configEditor;
                if (this.configType === 'surge') {
                    try {
                        const { configObject } = parseSurgeConfigInput(this.configEditor);
                        payloadContent = JSON.stringify(configObject);
                    } catch (parseError) {
                        const prefix = window.APP_TRANSLATIONS.configValidationError || 'Config validation error:';
                        const msg = `${prefix} ${parseError?.message || ''}`.trim();
                        this.notify(msg, 'error');
                        return;
                    }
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
                    this.updateConfigIdInUrl(configId);

                    const successMessage = window.APP_TRANSLATIONS.saveConfigSuccess || 'Configuration saved successfully!';
                    this.notify(`${successMessage} (${configId})`, 'success');
                } catch (error) {
                    console.error('Failed to save base config:', error);
                    const errorPrefix = this.configSaveFailedText || window.APP_TRANSLATIONS.configSaveFailed || 'Failed to save configuration';
                    this.notify(`${errorPrefix}: ${error?.message || 'Unknown error'}`, 'error');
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
                            throw new Error(window.APP_TRANSLATIONS.parserUnavailable || 'Parser unavailable. Please refresh and try again.');
                        }
                        window.jsyaml.load(content);
                        this.configValidationState = 'success';
                        this.configValidationMessage =
                            window.APP_TRANSLATIONS.validYamlConfig || 'YAML config is valid';
                    } else if (this.configType === 'surge') {
                        parseSurgeConfigInput(this.configEditor);
                        this.configValidationState = 'success';
                        this.configValidationMessage =
                            window.APP_TRANSLATIONS.validJsonConfig || 'JSON config is valid';
                    } else {
                        JSON.parse(content);
                        this.configValidationState = 'success';
                        this.configValidationMessage =
                            window.APP_TRANSLATIONS.validJsonConfig || 'JSON config is valid';
                    }
                } catch (error) {
                    this.configValidationState = 'error';
                    const prefix = window.APP_TRANSLATIONS.configValidationError || 'Config validation error: ';
                    this.configValidationMessage = `${prefix}${error?.message || ''}`;
                }
            },

            clearBaseConfig() {
                if (confirm(window.APP_TRANSLATIONS.confirmClearConfig)) {
                    this.configEditor = '';
                    localStorage.removeItem('configEditor');
                    this.currentConfigId = '';
                    this.updateConfigIdInUrl(null);
                }
            },

            clearAll() {
                if (confirm(window.APP_TRANSLATIONS.confirmClearAll)) {
                    this.input = '';
                    this.generatedLinks = null;
                    this.shortenedLinks = null;
                    this.previewData = null;
                    this.customShortCode = '';
                    localStorage.removeItem('customShortCode');
                }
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

            async submitForm() {
                this.loading = true;
                this.generatedLinks = null;
                this.validationMessage = '';
                this.shortenedLinks = null;
                try {
                    if (this.clashMode !== 'standard') {
                        const input = this.input;
                        const mode = this.clashMode;
                        const response = await fetch('/clash/validate', {
                            method: 'POST', headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ config: input, mode })
                        });
                        if (!response.ok) throw new Error(await response.text());
                        const result = await response.json();
                        if (this.input !== input || this.clashMode !== mode) return;
                        this.validationMessage = `${result.nodeCount} 个节点。${result.warnings.join(' ')}`;
                        const params = new URLSearchParams({ config: input, clash_mode: mode });
                        this.generatedLinks = { clash: `${window.location.origin}/clash?${params}` };
                        return;
                    }

                    const customRulesInput = typeof document !== 'undefined' ? document.querySelector('input[name="customRules"]') : null;
                    const customRules = customRulesInput && customRulesInput.value ? JSON.parse(customRulesInput.value) : [];

                    const origin = window.location.origin;
                    const params = new URLSearchParams();
                    params.append('config', this.input);
                    params.append('ua', this.customUA);
                    params.append('selectedRules', JSON.stringify(this.selectedRules));
                    params.append('customRules', JSON.stringify(customRules));

                    if (this.groupByCountry) params.append('group_by_country', 'true');
                    if (!this.includeAutoSelect) params.append('include_auto_select', 'false');
                    if (this.expandProviders) params.append('expand_providers', 'true');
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
                        xray: origin + '/xray?' + queryString,
                        singbox: origin + '/singbox?' + queryString,
                        clash: origin + '/clash?' + queryString,
                        surge: origin + '/surge?' + queryString
                    };

                    setTimeout(() => {
                        if (typeof document !== 'undefined') {
                            const resultsDiv = document.getElementById('subscription-results');
                            if (resultsDiv) {
                                resultsDiv.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                            }
                        }
                    }, 80);

                } catch (error) {
                    this.validationMessage = this.clashMode === 'standard'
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
                    return;
                }

                if (!this.generatedLinks) {
                    return;
                }

                this.shortening = true;
                try {
                    const origin = window.location.origin;
                    // All formats share one query; four writes can exceed KV's per-key limit.
                    const generated = this.generatedLinks;
                    const payload = { url: generated.clash };
                    const shortCode = this.customShortCode.trim();
                    if (shortCode) payload.shortCode = shortCode;
                    const response = await fetch(`${origin}/shorten-v2`, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify(payload)
                    });
                    if (!response.ok) throw new Error(await response.text());
                    const returnedCode = (await response.text()).trim();
                    const prefixMap = { xray: 'x', singbox: 'b', clash: 'c', surge: 's' };
                    if (this.generatedLinks === generated) {
                        this.shortenedLinks = Object.fromEntries(Object.entries(prefixMap).filter(([type]) => generated[type]).map(([type, prefix]) => [
                            type, `${origin}/${prefix}/${encodeURIComponent(returnedCode)}`
                        ]));
                    }
                    // Reuse the same URL when the user edits their sources later.
                    this.customShortCode = returnedCode;
                    localStorage.setItem('customShortCode', returnedCode);
                    this.notify('已发布固定短链接，后续修改节点可沿用此代码原址更新', 'success');
                } catch (error) {
                    this.validationMessage = error.message;
                    this.notify(error.message || window.APP_TRANSLATIONS.shortenFailed, 'error');
                    if (typeof window.document === 'undefined' && typeof alert === 'function') {
                        alert(window.APP_TRANSLATIONS.shortenFailed);
                    }
                } finally {
                    this.shortening = false;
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
                    this.tryParseSubscriptionUrl(val.trim());
                }, 500);
            },

            isSubscriptionUrl(text) {
                if (text.includes('\n')) {
                    return false;
                }

                try {
                    const url = new URL(text);
                    const pathMatch = url.pathname.match(/^\/([bcxs])\/([a-zA-Z0-9_-]+)$/);
                    if (pathMatch) {
                        return true;
                    }

                    const fullMatch = url.pathname.match(/^\/(singbox|clash|xray|surge)$/);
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

                    const shortMatch = urlToParse.pathname.match(/^\/([bcxs])\/([a-zA-Z0-9_-]+)$/);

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
                const rawMode = params.get('clash_mode') || 'standard';
                this.clashMode = rawMode === 'smart' ? 'inline' : rawMode;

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
                if (ua) {
                    this.customUA = ua;
                }

                const configId = params.get('configId');
                if (configId) {
                    this.currentConfigId = configId;
                    this.updateConfigIdInUrl(configId);
                }

                if (selectedRules || customRules || this.groupByCountry || this.expandProviders || this.enableClashUI ||
                    externalController || externalUiDownloadUrl || ua || configId) {
                    this.showAdvanced = true;
                }
            }
        }
    }
};
