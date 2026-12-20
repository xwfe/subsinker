/** @jsxRuntime automatic */
/** @jsxImportSource hono/jsx */

import { ValidatedTextarea } from './ValidatedTextarea.jsx';

export const CustomRules = (props) => {
    const { t } = props;

    return (
        <div x-data="customRulesData()" class="space-y-4">
            <div class="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
                <p class="text-xs text-slate-500 dark:text-slate-400">{t('customRulesSectionTooltip')}</p>

                <div class="inline-flex bg-slate-100 dark:bg-slate-800/90 rounded-lg p-0.5 border border-slate-200/70 dark:border-slate-700/70">
                    <button
                        type="button"
                        x-on:click="mode = 'form'"
                        x-bind:class="mode === 'form' ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm' : 'text-slate-500 dark:text-slate-400 hover:text-slate-700'"
                        class="px-3 py-1 rounded-md text-xs font-medium transition-all flex items-center gap-1.5"
                    >
                        <i class="fas fa-sliders-h text-[10px]"></i>
                        {t('customRulesForm')}
                    </button>
                    <button
                        type="button"
                        x-on:click="if (mode === 'form') { jsonContent = JSON.stringify(rules, null, 2); } mode = 'json'"
                        x-bind:class="mode === 'json' ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm' : 'text-slate-500 dark:text-slate-400 hover:text-slate-700'"
                        class="px-3 py-1 rounded-md text-xs font-medium transition-all flex items-center gap-1.5"
                    >
                        <i class="fas fa-code text-[10px]"></i>
                        {t('customRulesJSON')}
                    </button>
                </div>
            </div>

            {/* Form Mode */}
            <div x-show="mode === 'form'">
                <template x-if="rules.length === 0">
                    <div class="text-center py-8 bg-slate-50/70 dark:bg-slate-900/40 rounded-xl border border-dashed border-slate-200 dark:border-slate-700/80">
                        <p class="text-xs text-slate-500 dark:text-slate-400 mb-3">{t('noCustomRulesForm')}</p>
                        <button type="button" x-on:click="addRule()" class="px-3.5 py-1.5 bg-slate-900 dark:bg-primary-600 hover:bg-slate-800 dark:hover:bg-primary-500 text-white rounded-lg text-xs font-medium transition-colors inline-flex items-center gap-1.5">
                            <i class="fas fa-plus text-[10px]"></i>
                            {t('addCustomRule')}
                        </button>
                    </div>
                </template>

                <div class="space-y-3">
                    <template x-for="(rule, index) in rules" x-bind:key="index">
                        <div
                            x-data="{ show: false }"
                            x-init="$nextTick(() => show = true)"
                            x-show="show"
                            class="bg-slate-50/80 dark:bg-slate-900/50 rounded-xl p-4 border border-slate-200/80 dark:border-slate-700/80"
                            {...{ 'x-on:custom-rules-clear.window': 'show = false' }}
                        >
                            <div class="flex justify-between items-center mb-3 pb-2.5 border-b border-slate-200/70 dark:border-slate-800">
                                <span class="text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-2">
                                    <span class="w-5 h-5 rounded-md bg-primary-50 dark:bg-primary-900/40 text-primary-600 dark:text-primary-400 flex items-center justify-center text-[11px] font-mono" x-text="index + 1"></span>
                                    {t('customRule')}
                                </span>
                                <button
                                    type="button"
                                    x-on:click="show = false; setTimeout(() => removeRule(index), 150)"
                                    class="text-slate-400 hover:text-red-500 transition-colors p-1 rounded"
                                >
                                    <i class="fas fa-trash-alt text-xs"></i>
                                </button>
                            </div>

                            <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
                                <div class="col-span-1 md:col-span-2">
                                    <label class="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                                        {t('customRuleOutboundName')}
                                    </label>
                                    <input
                                        type="text"
                                        x-model="rule.name"
                                        class="w-full px-3 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/90 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-primary-500/25 focus:border-primary-500"
                                        placeholder="例如：MyRule"
                                    />
                                </div>

                                <div>
                                    <label class="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                                        {t('customRuleDomainSuffix')}
                                    </label>
                                    <input
                                        type="text"
                                        x-model="rule.domain_suffix"
                                        class="w-full px-3 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/90 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-primary-500/25 focus:border-primary-500"
                                        placeholder={t('customRuleDomainSuffixPlaceholder')}
                                    />
                                </div>

                                <div>
                                    <label class="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                                        {t('customRuleDomainKeyword')}
                                    </label>
                                    <input
                                        type="text"
                                        x-model="rule.domain_keyword"
                                        class="w-full px-3 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/90 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-primary-500/25 focus:border-primary-500"
                                        placeholder={t('customRuleDomainKeywordPlaceholder')}
                                    />
                                </div>

                                <div>
                                    <label class="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1 flex items-center gap-1">
                                        {t('customRuleSrcIPCIDR')}
                                        <i class="fas fa-info-circle text-slate-400 cursor-help" title={t('customRuleSrcIPCIDRTooltip')}></i>
                                    </label>
                                    <input
                                        type="text"
                                        x-model="rule.src_ip_cidr"
                                        class="w-full px-3 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/90 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-primary-500/25 focus:border-primary-500"
                                        placeholder={t('customRuleSrcIPCIDRPlaceholder')}
                                    />
                                </div>

                                <div>
                                    <label class="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                                        {t('customRuleIPCIDR')}
                                    </label>
                                    <input
                                        type="text"
                                        x-model="rule.ip_cidr"
                                        class="w-full px-3 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/90 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-primary-500/25 focus:border-primary-500"
                                        placeholder={t('customRuleIPCIDRPlaceholder')}
                                    />
                                </div>

                                <div>
                                    <label class="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1 flex items-center gap-1">
                                        {t('customRuleProtocol')}
                                        <i class="fas fa-info-circle text-slate-400 cursor-help" title={t('customRuleProtocolTooltip')}></i>
                                    </label>
                                    <input
                                        type="text"
                                        x-model="rule.protocol"
                                        class="w-full px-3 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/90 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-primary-500/25 focus:border-primary-500"
                                        placeholder={t('customRuleProtocolPlaceholder')}
                                    />
                                </div>

                                <div>
                                    <label class="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1 flex items-center gap-1">
                                        {t('customRuleGeoSite')}
                                        <i class="fas fa-info-circle text-slate-400 cursor-help" title={t('customRuleGeoSiteTooltip')}></i>
                                    </label>
                                    <input
                                        type="text"
                                        x-model="rule.site"
                                        class="w-full px-3 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/90 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-primary-500/25 focus:border-primary-500"
                                        placeholder={t('customRuleGeoSitePlaceholder')}
                                    />
                                </div>

                                <div>
                                    <label class="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1 flex items-center gap-1">
                                        {t('customRuleGeoIP')}
                                        <i class="fas fa-info-circle text-slate-400 cursor-help" title={t('customRuleGeoIPTooltip')}></i>
                                    </label>
                                    <input
                                        type="text"
                                        x-model="rule.ip"
                                        class="w-full px-3 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/90 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-primary-500/25 focus:border-primary-500"
                                        placeholder={t('customRuleGeoIPPlaceholder')}
                                    />
                                </div>
                            </div>
                        </div>
                    </template>
                </div>

                <div class="mt-3 flex flex-wrap gap-2" x-show="rules.length > 0">
                    <button type="button" x-on:click="addRule()" class="px-3 py-1.5 bg-primary-50 dark:bg-primary-900/25 text-primary-600 dark:text-primary-400 rounded-lg hover:bg-primary-100 dark:hover:bg-primary-900/40 transition-colors text-xs font-medium flex items-center gap-1.5">
                        <i class="fas fa-plus text-[10px]"></i>
                        {t('addCustomRule')}
                    </button>
                    <button type="button" x-on:click="clearAll()" class="px-3 py-1.5 bg-red-50 dark:bg-red-900/20 text-red-600 dark:text-red-400 rounded-lg hover:bg-red-100 dark:hover:bg-red-900/35 transition-colors text-xs font-medium flex items-center gap-1.5">
                        <i class="fas fa-trash text-[10px]"></i>
                        {t('clearAll')}
                    </button>
                </div>
            </div>

            {/* JSON Mode with Single/Multi-line Comment & Syntax Highlighting */}
            <div x-show="mode === 'json'">
                <ValidatedTextarea
                    id="customRulesJson"
                    name="customRulesJson"
                    model="jsonContent"
                    placeholder={'// 支持 // 与 /* ... */ 注释\n[{"name": "MyRule", "src_ip_cidr": "192.168.1.13/32", "domain_suffix": "example.com", "outbound": "Proxy"}]'}
                    variant="mono"
                    cmMode="jsonc"
                    textareaClass="h-[192px] min-h-[12rem]"
                    textareaAttrs={{
                        'x-on:keydown': 'handleJsonKeydown($event)'
                    }}
                    labelWrapperClass="flex items-center justify-end mb-2"
                    labelActionsWrapperClass="flex flex-wrap gap-1.5"
                    labelActions={[
                        {
                            key: 'json-line-comment',
                            icon: 'fas fa-hashtag text-[10px]',
                            label: '单行注释',
                            hideLabelOnMobile: true,
                            title: '切换 // 单行注释 (⌘/ 或 Ctrl+/)',
                            className: 'px-2 py-1 text-xs font-medium bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-300 rounded hover:bg-gray-200 dark:hover:bg-gray-600 transition-colors flex items-center gap-1',
                            attrs: { 'x-on:click': 'toggleJsonLineComment()' }
                        },
                        {
                            key: 'json-block-comment',
                            icon: 'fas fa-code text-[10px]',
                            label: '多行注释',
                            hideLabelOnMobile: true,
                            title: '切换 /* ... */ 多行注释 (Shift+Alt+A)',
                            className: 'px-2 py-1 text-xs font-medium bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-300 rounded hover:bg-gray-200 dark:hover:bg-gray-600 transition-colors flex items-center gap-1',
                            attrs: { 'x-on:click': 'toggleJsonBlockComment()' }
                        }
                    ]}
                    inlineActionsWrapperClass="absolute bottom-3 right-3 z-20 flex gap-1.5"
                    preserveLabelSpace={false}
                    pasteLabel={t('paste')}
                    clearLabel={t('clear')}
                    validation={{
                        button: {
                            key: 'validate-json',
                            label: t('validateJSON'),
                            attrs: { 'x-on:click': 'validateJson()' }
                        },
                        error: {
                            show: 'jsonError',
                            textExpr: 'jsonError'
                        },
                        success: {
                            show: 'jsonValid',
                            text: t('allJSONValid')
                        }
                    }}
                />
            </div>

            <input type="hidden" name="customRules" x-bind:value="JSON.stringify(rules)" />

            <script dangerouslySetInnerHTML={{
                __html: `
        function customRulesData() {
          const stripRuleJsonComments = (raw) => {
            if (!raw || typeof raw !== 'string') return '';
            let out = '';
            let inStr = false;
            let inBlock = false;
            let i = 0;
            while (i < raw.length) {
              const ch = raw[i];
              const next = i + 1 < raw.length ? raw[i + 1] : '';
              if (inBlock) {
                if (ch === '*' && next === '/') { inBlock = false; i += 2; continue; }
                if (ch === '\\n') out += '\\n';
                i += 1;
                continue;
              }
              if (inStr) {
                if (ch === '\\\\' && i + 1 < raw.length) { out += raw.slice(i, i + 2); i += 2; continue; }
                if (ch === '"') inStr = false;
                out += ch;
                i += 1;
                continue;
              }
              if (ch === '"') { inStr = true; out += ch; i += 1; continue; }
              if (ch === '/' && next === '*') { inBlock = true; i += 2; continue; }
              if ((ch === '/' && next === '/') || ch === '#') {
                while (i < raw.length && raw[i] !== '\\n') i += 1;
                continue;
              }
              out += ch;
              i += 1;
            }
            let clean = '';
            inStr = false;
            i = 0;
            while (i < out.length) {
              const ch = out[i];
              if (inStr) {
                if (ch === '\\\\' && i + 1 < out.length) { clean += out.slice(i, i + 2); i += 2; continue; }
                if (ch === '"') inStr = false;
                clean += ch;
                i += 1;
                continue;
              }
              if (ch === '"') { inStr = true; clean += ch; i += 1; continue; }
              if (ch === ',') {
                let k = i + 1;
                while (k < out.length && /\\s/.test(out[k])) k++;
                if (k < out.length && (out[k] === '}' || out[k] === ']')) { i += 1; continue; }
              }
              clean += ch;
              i += 1;
            }
            return clean;
          };

          return {
            mode: 'form',
            rules: [],
            jsonContent: '[]',
            jsonError: null,
            jsonValid: false,
            _lastRulesSig: '[]',

            init() {
              const notifyParentChanged = () => {
                if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
                  window.dispatchEvent(new CustomEvent('custom-rules-changed'));
                }
              };

              this.$watch('rules', (value) => {
                const nextSig = JSON.stringify(Array.isArray(value) ? value : []);
                if (this.mode === 'form') {
                  this.jsonContent = JSON.stringify(value, null, 2);
                }
                if (nextSig === this._lastRulesSig) return;
                this._lastRulesSig = nextSig;
                notifyParentChanged();
              });

              this.$watch('jsonContent', (value) => {
                if (this.mode === 'json') {
                  try {
                    const cleaned = stripRuleJsonComments(value).trim();
                    const parsed = JSON.parse(cleaned || '[]');
                    if (Array.isArray(parsed)) {
                      const nextSig = JSON.stringify(parsed);
                      this.jsonError = null;
                      this.jsonValid = true;
                      setTimeout(() => this.jsonValid = false, 3000);
                      if (nextSig === this._lastRulesSig) {
                        return;
                      }
                      this._lastRulesSig = nextSig;
                      this.rules = parsed;
                      notifyParentChanged();
                    } else {
                      this.jsonError = '${t('mustBeArray')}';
                    }
                  } catch (e) {
                    this.jsonError = e.message;
                  }
                }
              });

              window.addEventListener('restore-custom-rules', (event) => {
                if (event.detail && Array.isArray(event.detail.rules)) {
                  this._lastRulesSig = JSON.stringify(event.detail.rules);
                  this.rules = event.detail.rules;
                  this.jsonContent = typeof event.detail.rawJson === 'string' && event.detail.rawJson.trim()
                    ? event.detail.rawJson
                    : JSON.stringify(event.detail.rules, null, 2);
                  this.mode = (event.detail.rules.length > 0 || (typeof event.detail.rawJson === 'string' && event.detail.rawJson.trim() && event.detail.rawJson.trim() !== '[]')) ? 'json' : 'form';
                }
              });
            },

            toggleJsonLineComment() {
              if (typeof window !== 'undefined' && window.SubSinkerEditor && window.SubSinkerEditor.has('customRulesJson')) {
                window.SubSinkerEditor.toggleLineComment('customRulesJson', '// ');
                return;
              }
              const el = document.getElementById('customRulesJson');
              const text = String(this.jsonContent || '');
              const selStart = el ? el.selectionStart : 0;
              const selEnd = el ? el.selectionEnd : text.length;
              const lineStart = text.lastIndexOf('\\n', Math.max(0, selStart - 1)) + 1;
              const effEnd = (selEnd > selStart && text[selEnd - 1] === '\\n') ? selEnd - 1 : selEnd;
              const nextNl = text.indexOf('\\n', effEnd);
              const lineEnd = nextNl === -1 ? text.length : nextNl;
              const lines = text.slice(lineStart, lineEnd).split('\\n');
              const nonEmpty = lines.filter(l => l.trim().length > 0);
              const allCommented = nonEmpty.length > 0 && nonEmpty.every(l => /^\\s*(?:\\/\\/|#)/.test(l) && !/^\\s*\\/\\*/.test(l));
              const updated = (allCommented
                ? lines.map(l => l.replace(/^(\\s*)(?:\\/\\/\\s?|#\\s?)/, '$1'))
                : lines.map(l => l.trim() ? ('// ' + l) : l)
              ).join('\\n');
              this.jsonContent = text.slice(0, lineStart) + updated + text.slice(lineEnd);
              this.$nextTick(() => { if (el) { el.focus(); el.setSelectionRange(lineStart, lineStart + updated.length); } });
            },

            toggleJsonBlockComment() {
              if (typeof window !== 'undefined' && window.SubSinkerEditor && window.SubSinkerEditor.has('customRulesJson')) {
                window.SubSinkerEditor.toggleBlockComment('customRulesJson');
                return;
              }
              const el = document.getElementById('customRulesJson');
              const text = String(this.jsonContent || '');
              const selStart = el ? el.selectionStart : 0;
              const selEnd = el ? el.selectionEnd : text.length;
              const lineStart = text.lastIndexOf('\\n', Math.max(0, selStart - 1)) + 1;
              const effEnd = (selEnd > selStart && text[selEnd - 1] === '\\n') ? selEnd - 1 : selEnd;
              const nextNl = text.indexOf('\\n', effEnd);
              const lineEnd = nextNl === -1 ? text.length : nextNl;
              const block = text.slice(lineStart, lineEnd);
              const trimmed = block.trim();
              const updated = (trimmed.startsWith('/*') && trimmed.endsWith('*/') && trimmed.length >= 4)
                ? block.replace(/^(\\s*)\\/\\*\\s?\\r?\\n?/, '$1').replace(/\\r?\\n?\\s?\\*\\/(\\s*)$/, '$1')
                : ('/*\\n' + block + '\\n*/');
              this.jsonContent = text.slice(0, lineStart) + updated + text.slice(lineEnd);
              this.$nextTick(() => { if (el) { el.focus(); el.setSelectionRange(lineStart, lineStart + updated.length); } });
            },

            handleJsonKeydown(event) {
              const hasMod = Boolean(event.metaKey || event.ctrlKey);
              if (hasMod && !event.shiftKey && !event.altKey && (event.key === '/' || event.code === 'Slash')) {
                event.preventDefault();
                this.toggleJsonLineComment();
                return;
              }
              const isBlock = (event.shiftKey && event.altKey && !hasMod && (event.code === 'KeyA' || event.key === 'A' || event.key === 'a'))
                || (hasMod && event.shiftKey && !event.altKey && (event.key === '/' || event.key === '?' || event.code === 'Slash'));
              if (isBlock) {
                event.preventDefault();
                this.toggleJsonBlockComment();
              }
            },

            addRule() {
              this.rules.push({
                name: '',
                domain_suffix: '',
                domain_keyword: '',
                src_ip_cidr: '',
                ip_cidr: '',
                protocol: '',
                site: '',
                ip: '',
                outbound: ''
              });
            },

            removeRule(index) {
              this.rules.splice(index, 1);
            },

            clearAll() {
              if (!confirm('${t('confirmClearAllRules')}')) {
                return;
              }
              this.$dispatch('custom-rules-clear');
              setTimeout(() => {
                this.rules = [];
                this.jsonContent = '[]';
              }, 150);
            },

            validateJson() {
              try {
                const cleaned = stripRuleJsonComments(this.jsonContent).trim();
                const parsed = JSON.parse(cleaned || '[]');
                if (Array.isArray(parsed)) {
                  this.rules = parsed;
                  this.jsonError = null;
                  this.jsonValid = true;
                  setTimeout(() => this.jsonValid = false, 3000);
                } else {
                  this.jsonError = '${t('mustBeArray')}';
                }
              } catch (e) {
                this.jsonError = e.message;
              }
            }
          }
        }
      `}} />
        </div>
    );
};
