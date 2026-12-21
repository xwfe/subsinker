/** @jsxRuntime automatic */
/** @jsxImportSource hono/jsx */
import { UNIFIED_RULES } from '../../config/index.js';
import { CustomRules } from '../CustomRules.jsx';
import { ValidatedTextarea } from '../ValidatedTextarea.jsx';

export const CustomRoutingDrawer = ({ t, isEn }) => (
          <div x-show="clashMode === 'custom'" class="border-t border-slate-200/70 dark:border-slate-800/80">
            <button
              type="button"
              class="w-full px-4 sm:px-5 py-3 flex items-center justify-between text-left bg-slate-50/40 dark:bg-slate-900/25 hover:bg-slate-50/90 dark:hover:bg-slate-800/40 transition-colors"
              x-on:click="showAdvanced = !showAdvanced"
            >
              <div class="flex flex-wrap items-center gap-2">
                <i class="fas fa-route text-xs text-slate-400"></i>
                <span class="text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-200">
                  {isEn ? 'Multi-Client Routing & Base Template' : '四端分流规则与底包定制'}
                </span>
                <span class="text-[11px] text-slate-400 dark:text-slate-500 hidden md:inline">（仅「自定义」四端输出封装适用，不影响节点体检与上游拉取）</span>
                <div class="flex items-center gap-1.5 ml-1">
                  <span class="px-2 py-0.5 rounded-md text-[11px] bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 font-mono tabular-nums" x-text="selectedRules.length + ' 项规则'"></span>
                  <span x-cloak x-show="groupByCountry" class="px-2 py-0.5 rounded-md text-[11px] bg-primary-50 dark:bg-primary-950/60 text-primary-600 dark:text-primary-400">按地区分组</span>
                  <span x-cloak x-show="expandProviders" class="px-2 py-0.5 rounded-md text-[11px] bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400">内联展开订阅</span>
                  <span x-cloak x-show="currentConfigId" class="px-2 py-0.5 rounded-md text-[11px] bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 font-mono">自定义底包</span>
                </div>
              </div>
              <i class="fas fa-chevron-down text-xs text-slate-400 transition-transform duration-200" x-bind:class="{'rotate-180': showAdvanced}"></i>
            </button>

            <div x-cloak x-show="showAdvanced" class="border-t border-slate-200/70 dark:border-slate-800/80">
              {/* Clean Horizontal Tabs */}
              <div class="px-4 sm:px-5 pt-3 border-b border-slate-200/70 dark:border-slate-800/80 flex items-center gap-1 overflow-x-auto thin-scroll bg-slate-50/50 dark:bg-slate-900/30">
                {[
                  { id: 'rules', icon: 'fa-filter', label: t('ruleSelection') },
                  { id: 'customRules', icon: 'fa-route', label: t('customRulesSection') },
                  { id: 'general', icon: 'fa-cog', label: t('generalSettings') },
                  { id: 'baseConfig', icon: 'fa-file-code', label: t('baseConfigSettings') }
                ].map((tab) => (
                  <button
                    type="button"
                    key={tab.id}
                    x-on:click={`activeTab = '${tab.id}'`}
                    x-bind:class={`activeTab === '${tab.id}'
                      ? 'border-primary-500 text-primary-600 dark:text-primary-400 font-semibold'
                      : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 font-medium'`}
                    class="px-3 py-2 text-xs border-b-2 whitespace-nowrap transition-colors flex items-center gap-1.5 -mb-px"
                  >
                    <i class={`fas ${tab.icon} text-[10px]`}></i>
                    <span>{tab.label}</span>
                  </button>
                ))}
              </div>

              <div class="p-4 sm:p-5">
                {/* Tab 1: Rule Presets & Checkboxes */}
                <div x-show="activeTab === 'rules'" class="space-y-4">
                  <div class="flex flex-wrap items-center justify-between gap-2">
                    <span class="text-xs text-slate-500 dark:text-slate-400">{t('ruleSelectionTooltip')}</span>
                    <div class="inline-flex bg-slate-100 dark:bg-slate-800/90 rounded-lg p-0.5 border border-slate-200/70 dark:border-slate-700/70">
                      {[
                        { key: 'minimal', label: t('minimal') },
                        { key: 'balanced', label: t('balanced') },
                        { key: 'comprehensive', label: t('comprehensive') },
                        { key: 'custom', label: t('custom') }
                      ].map((preset) => (
                        <button
                          type="button"
                          key={preset.key}
                          x-on:click={`selectedPredefinedRule = '${preset.key}'; applyPredefinedRule()`}
                          x-bind:class={`selectedPredefinedRule === '${preset.key}'
                            ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm'
                            : 'text-slate-500 dark:text-slate-400 hover:text-slate-700'`}
                          class="px-2.5 py-1 rounded-md text-xs font-medium transition-all"
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div class="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {UNIFIED_RULES.map((rule) => (
                      <label class="flex items-center px-3 py-2 rounded-lg border border-slate-200/80 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60 cursor-pointer transition-colors">
                        <input
                          type="checkbox"
                          value={rule.name}
                          x-model="selectedRules"
                          x-on:change="selectedPredefinedRule = 'custom'"
                          class="w-3.5 h-3.5 text-primary-600 rounded border-slate-300 focus:ring-primary-500 dark:bg-slate-800 dark:border-slate-600"
                        />
                        <span class="ml-2.5 text-xs font-medium text-slate-700 dark:text-slate-300 truncate">
                          {t(`outboundNames.${rule.name}`)}
                        </span>
                      </label>
                    ))}
                  </div>
                </div>

                {/* Tab 2: Custom Rules */}
                <div x-cloak x-show="activeTab === 'customRules'">
                  <CustomRules t={t} />
                </div>

                {/* Tab 3: General & Multi-Source Merge Options */}
                <div x-cloak x-show="activeTab === 'general'" class="space-y-3">
                  <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 rounded-xl border border-slate-200/70 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/40">
                    <div>
                      <div class="text-xs font-semibold text-slate-800 dark:text-slate-200">规则集下载加速源（Rule-Set 镜像切换）</div>
                      <div class="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">当客户端直连 GitHub 拉取分流规则集缓慢或失败时，可切换加速镜像源（随订阅参数无状态生效）。</div>
                    </div>
                    <select
                      x-model="rulesetMirror"
                      class="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 shrink-0"
                    >
                      <option value="gh-proxy">gh-proxy 镜像加速（默认）</option>
                      <option value="jsdelivr">jsDelivr 全球 CDN</option>
                      <option value="github">GitHub Raw 原生直连</option>
                    </select>
                  </div>

                  <label class="flex items-center justify-between p-3 rounded-xl border border-slate-200/70 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/40 cursor-pointer">
                    <div>
                      <div class="text-xs font-semibold text-slate-800 dark:text-slate-200">{t('expandProviders')}</div>
                      <div class="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{t('expandProvidersTip')}</div>
                    </div>
                    <div class="relative inline-flex items-center shrink-0 ml-3">
                      <input type="checkbox" x-model="expandProviders" class="sr-only peer" />
                      <div class="w-9 h-5 bg-slate-200 dark:bg-slate-700 rounded-full peer peer-checked:after:translate-x-full after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-primary-600"></div>
                    </div>
                  </label>

                  <label class="flex items-center justify-between p-3 rounded-xl border border-slate-200/70 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/40 cursor-pointer">
                    <div>
                      <div class="text-xs font-semibold text-slate-800 dark:text-slate-200">{t('groupByCountry')}</div>
                      <div class="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{t('groupByCountryTip')}</div>
                    </div>
                    <div class="relative inline-flex items-center shrink-0 ml-3">
                      <input type="checkbox" x-model="groupByCountry" class="sr-only peer" />
                      <div class="w-9 h-5 bg-slate-200 dark:bg-slate-700 rounded-full peer peer-checked:after:translate-x-full after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-primary-600"></div>
                    </div>
                  </label>

                  <label class="flex items-center justify-between p-3 rounded-xl border border-slate-200/70 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/40 cursor-pointer">
                    <span class="text-xs font-semibold text-slate-800 dark:text-slate-200">{t('includeAutoSelect')}</span>
                    <div class="relative inline-flex items-center shrink-0 ml-3">
                      <input type="checkbox" x-model="includeAutoSelect" class="sr-only peer" />
                      <div class="w-9 h-5 bg-slate-200 dark:bg-slate-700 rounded-full peer peer-checked:after:translate-x-full after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-primary-600"></div>
                    </div>
                  </label>

                  <label class="flex items-center justify-between p-3 rounded-xl border border-slate-200/70 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/40 cursor-pointer">
                    <div>
                      <div class="text-xs font-semibold text-slate-800 dark:text-slate-200">{t('enableClashUI')}</div>
                      <div class="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{t('enableClashUITip')}</div>
                    </div>
                    <div class="relative inline-flex items-center shrink-0 ml-3">
                      <input type="checkbox" x-model="enableClashUI" class="sr-only peer" />
                      <div class="w-9 h-5 bg-slate-200 dark:bg-slate-700 rounded-full peer peer-checked:after:translate-x-full after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-primary-600"></div>
                    </div>
                  </label>

                  <div x-cloak x-show="enableClashUI" class="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    <div>
                      <label class="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">{t('externalController')}</label>
                      <input type="text" x-model="externalController" class="w-full px-3 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-mono" placeholder={t('externalControllerPlaceholder')} />
                    </div>
                    <div>
                      <label class="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">{t('externalUiDownloadUrl')}</label>
                      <input type="text" x-model="externalUiDownloadUrl" class="w-full px-3 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-mono" placeholder={t('externalUiDownloadUrlPlaceholder')} />
                    </div>
                  </div>
                </div>

                {/* Tab 4: Base Config & Subconverter External URL */}
                <div x-cloak x-show="activeTab === 'baseConfig'" class="space-y-5">
                  <div>
                    <div class="flex items-center justify-between mb-2.5">
                      <span class="text-xs font-semibold text-slate-700 dark:text-slate-200">{t('baseConfigTooltip')}</span>
                      <select x-model="configType" class="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200">
                        <option value="singbox">Sing-Box (JSON)</option>
                        <option value="clash">Clash (YAML)</option>
                        <option value="surge">Surge (JSON / INI)</option>
                      </select>
                    </div>

                    <ValidatedTextarea
                      id="configEditor"
                      name="configEditor"
                      model="configEditor"
                      placeholder={isEn ? 'Paste custom base template (supports // # ; and /* */ comments)...' : '在此粘贴自定义基础配置模板（JSON / YAML / INI，支持 // # ; 单行与 /* */ 多行注释）…'}
                      variant="mono"
                      cmMode="config"
                      cmConfigType="singbox"
                      textareaClass="h-[176px] min-h-[148px]"
                      textareaAttrs={{
                        'x-on:keydown': "handleEditorKeydown($event, 'configEditor', 'configEditor')"
                      }}
                      labelWrapperClass="flex items-center justify-end mb-1.5"
                      labelActionsWrapperClass="flex flex-wrap gap-1.5"
                      labelActions={[
                        {
                          key: 'cfg-line-comment',
                          icon: 'fas fa-hashtag text-[10px]',
                          label: isEn ? 'Line Comment' : '单行注释',
                          hideLabelOnMobile: true,
                          title: '切换单行注释 (⌘/ 或 Ctrl+/)',
                          className: 'px-2 py-1 text-xs font-medium bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-300 rounded hover:bg-gray-200 dark:hover:bg-gray-600 transition-colors flex items-center gap-1',
                          attrs: { 'x-on:click': "toggleLineComment('configEditor', 'configEditor')" }
                        },
                        {
                          key: 'cfg-block-comment',
                          icon: 'fas fa-code text-[10px]',
                          label: isEn ? 'Block /* */' : '多行注释',
                          hideLabelOnMobile: true,
                          title: '切换 /* ... */ 多行注释 (Shift+Alt+A)',
                          className: 'px-2 py-1 text-xs font-medium bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-300 rounded hover:bg-gray-200 dark:hover:bg-gray-600 transition-colors flex items-center gap-1',
                          attrs: { 'x-on:click': "toggleBlockComment('configEditor', 'configEditor')" }
                        }
                      ]}
                      pasteLabel={t('paste')}
                      clearLabel={t('clear')}
                      validation={{
                        button: {
                          key: 'validate-config',
                          label: t('validateConfig'),
                          className:
                            'px-2.5 py-1 bg-slate-200/80 dark:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-md text-xs font-medium hover:bg-slate-300 dark:hover:bg-slate-600 transition-colors flex items-center gap-1.5',
                          attrs: {
                            'x-on:click': 'validateBaseConfig()'
                          }
                        },
                        success: {
                          show: "configValidationState === 'success'",
                          textExpr: 'configValidationMessage'
                        },
                        error: {
                          show: "configValidationState === 'error'",
                          textExpr: 'configValidationMessage'
                        }
                      }}
                      inlineActionsWrapperClass="absolute bottom-3 right-3 z-20 flex gap-1.5"
                      preserveLabelSpace={false}
                    />

                    <div class="flex flex-wrap justify-end gap-2 mt-3">
                      <button
                        id="base-config-diff-btn"
                        type="button"
                        x-show="configEditor && configEditor.trim().length > 0"
                        x-on:click="openBaseConfigDiffPreview()"
                        class="px-3 py-1.5 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200/80 dark:border-slate-700 rounded-lg hover:border-primary-400 hover:text-primary-600 dark:hover:text-primary-400 transition-colors font-medium text-xs flex items-center gap-1.5"
                        title="只读对比当前编辑底包与已保存/默认模板的行级差异"
                      >
                        <i class="fas fa-code-compare text-[11px]"></i>
                        <span>对比差异</span>
                      </button>
                      <button
                        type="button"
                        x-on:click="requestSaveBaseConfig()"
                        x-bind:disabled="savingConfig"
                        class="px-3.5 py-1.5 bg-slate-900 dark:bg-primary-600 text-white rounded-lg hover:bg-slate-800 dark:hover:bg-primary-500 transition-colors font-medium text-xs disabled:opacity-60 flex items-center gap-1.5"
                      >
                        <i class="fas text-[11px]" x-bind:class="savingConfig ? 'fa-spinner fa-spin' : 'fa-save'"></i>
                        <span x-text="savingConfig ? savingConfigText : saveConfigText">{t('saveConfig')}</span>
                      </button>
                      <button type="button" x-on:click="clearBaseConfig()" class="px-3.5 py-1.5 bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-400 rounded-lg hover:bg-red-100 dark:hover:bg-red-900/40 transition-colors font-medium text-xs">
                        {t('clearConfig')}
                      </button>
                    </div>
                  </div>

                  <div class="pt-4 border-t border-slate-200/70 dark:border-slate-800">
                    <div class="flex items-center justify-between gap-2 mb-1.5">
                      <span class="text-xs font-semibold text-slate-700 dark:text-slate-200">{t('subconverterConfigTitle')}</span>
                      <button
                        type="button"
                        x-on:click="copySubconverterUrl()"
                        class="px-2.5 py-1 rounded-md transition-colors font-medium text-xs flex items-center gap-1.5"
                        x-bind:class="subconverterCopied ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400' : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'"
                      >
                        <i class="fas text-[10px]" x-bind:class="subconverterCopied ? 'fa-check' : 'fa-copy'"></i>
                        <span x-text={`subconverterCopied ? '${t('copiedSubconverterUrl')}' : '${t('copySubconverterUrl')}'`}></span>
                      </button>
                    </div>
                    <p class="text-[11px] text-slate-500 dark:text-slate-400 mb-2">{t('subconverterConfigDesc')}</p>
                    <div class="px-3 py-2 rounded-lg border border-slate-200/80 dark:border-slate-800 bg-slate-50 dark:bg-[#0b101b]">
                      <p class="font-mono text-xs text-slate-600 dark:text-slate-400 break-all" x-text="getSubconverterUrl()"></p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
);
