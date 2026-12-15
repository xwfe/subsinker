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
                        x-on:click="mode = 'json'"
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
                                        placeholder="e.g., MyRule"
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

            {/* JSON Mode */}
            <div x-show="mode === 'json'">
                <ValidatedTextarea
                    id="customRulesJson"
                    name="customRulesJson"
                    model="jsonContent"
                    placeholder='[{"name": "MyRule", "src_ip_cidr": "192.168.1.13/32", "domain_suffix": "example.com", "outbound": "Proxy"}]'
                    variant="mono"
                    textareaClass="min-h-[12rem]"
                    labelWrapperClass="flex items-center justify-end mb-2"
                    labelActionsWrapperClass="flex gap-1.5"
                    inlineActionsWrapperClass="absolute bottom-3 right-3 flex gap-1.5"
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
          return {
            mode: 'form',
            rules: [],
            jsonContent: '[]',
            jsonError: null,
            jsonValid: false,
            
            init() {
              this.$watch('rules', (value) => {
                if (this.mode === 'form') {
                  this.jsonContent = JSON.stringify(value, null, 2);
                }
              });

              this.$watch('jsonContent', (value) => {
                if (this.mode === 'json') {
                  try {
                    const parsed = JSON.parse(value);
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
              });

              window.addEventListener('restore-custom-rules', (event) => {
                if (event.detail && Array.isArray(event.detail.rules)) {
                  this.rules = event.detail.rules;
                  this.jsonContent = JSON.stringify(event.detail.rules, null, 2);
                  this.mode = 'json';
                }
              });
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
                const parsed = JSON.parse(this.jsonContent);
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
