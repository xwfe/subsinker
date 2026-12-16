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
            qrModalUrl: '',
            qrSvgHtml: '',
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

            async previewNodes() {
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
                    this.showPreviewNodesTable = false;
                } catch (error) {
                    this.validationMessage = error?.message || '预览失败';
                    this.notify(this.validationMessage, 'error');
                } finally {
                    this.previewLoading = false;
                }
            },

            openQrModal(title, url) {
                if (!url) return;
                this.qrModalTitle = title;
                this.qrModalUrl = url;
                if (typeof window.qrcode === 'function') {
                    try {
                        const qr = window.qrcode(0, 'M');
                        qr.addData(url);
                        qr.make();
                        this.qrSvgHtml = qr.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
                    } catch (e) {
                        this.qrSvgHtml = '';
                    }
                }
                this.qrModalOpen = true;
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

            async shortenLinks() {
                if (this.shortenedLinks) {
                    this.notify(window.APP_TRANSLATIONS.alreadyShortened, 'info');
                    if (typeof window.document === 'undefined' && typeof alert === 'function') {
                        alert(window.APP_TRANSLATIONS.alreadyShortened);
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
