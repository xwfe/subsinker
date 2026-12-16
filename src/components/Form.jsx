/** @jsxRuntime automatic */
/** @jsxImportSource hono/jsx */
import { PREDEFINED_RULE_SETS, UNIFIED_RULES } from '../config/index.js';
import { CustomRules } from './CustomRules.jsx';
import { TextareaWithActions } from './TextareaWithActions.jsx';
import { ValidatedTextarea } from './ValidatedTextarea.jsx';
import { formLogicFn } from './formLogic.js';

const LINK_FIELDS = [
  { key: 'clash', labelKey: 'clashLink', badge: 'YAML', accent: 'text-primary-600 dark:text-primary-400 bg-primary-50 dark:bg-primary-950/60 border-primary-200/70 dark:border-primary-800/60', clientScheme: 'clash://install-config?url=' },
  { key: 'singbox', labelKey: 'singboxLink', badge: 'JSON', accent: 'text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200/70 dark:border-emerald-800/60', clientScheme: 'sing-box://import-remote-profile?url=' },
  { key: 'surge', labelKey: 'surgeLink', badge: 'CONF', accent: 'text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/60 border-indigo-200/70 dark:border-indigo-800/60', clientScheme: 'surge:///install-config?url=' },
  { key: 'xray', labelKey: 'xrayLink', badge: 'BASE64', accent: 'text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/60 border-amber-200/70 dark:border-amber-800/60', clientScheme: '' }
];

const SUPPORTED_PROTOCOL_TAGS = [
  'HTTPS 订阅', 'VLESS', 'VMess', 'Hysteria2', 'Trojan',
  'SS / SSR', 'TUIC', 'AnyTLS', 'SOCKS5 / HTTP', 'WireGuard',
  'YAML / JSON / Surge', '// # ; /* */ 注释'
];

export const Form = (props) => {
  const { t, lang } = props;

  const translations = {
    processing: t('processing'),
    convert: t('convert'),
    saveConfigSuccess: t('saveConfigSuccess'),
    saveConfig: t('saveConfig'),
    savingConfig: t('savingConfig'),
    configContentRequired: t('configContentRequired'),
    configSaveFailed: t('configSaveFailed'),
    confirmClearConfig: t('confirmClearConfig'),
    confirmClearAll: t('confirmClearAll'),
    errorGeneratingLinks: t('errorGeneratingLinks'),
    shortenLinks: t('shortenLinks'),
    shortening: t('shortening'),
    alreadyShortened: t('alreadyShortened'),
    shortenFailed: t('shortenFailed'),
    customShortCode: t('customShortCode'),
    optional: t('optional'),
    customShortCodePlaceholder: t('customShortCodePlaceholder'),
    showFullLinks: t('showFullLinks'),
    urlParsedSuccess: t('urlParsedSuccess'),
    validJsonConfig: t('validJsonConfig'),
    validYamlConfig: t('validYamlConfig'),
    parserUnavailable: t('parserUnavailable'),
    configValidationError: t('configValidationError')
  };

  const scriptContent = `
    window.APP_TRANSLATIONS = ${JSON.stringify(translations)};
    window.PREDEFINED_RULE_SETS = ${JSON.stringify(PREDEFINED_RULE_SETS)};
    window.APP_LANG = ${JSON.stringify(lang || 'zh-CN')};
    if (typeof __name === 'undefined') { var __name = function(fn) { return fn; }; }
    (${formLogicFn.toString()})();
  `;

  return (
    <div x-data="formData()" x-init="init()" class="space-y-5">
      {/* Floating Non-Blocking Toast */}
      <div
        x-cloak
        x-show="toastMessage"
        x-transition:enter="transition ease-out duration-200"
        x-transition:enter-start="opacity-0 -translate-y-2 scale-95"
        x-transition:enter-end="opacity-100 translate-y-0 scale-100"
        x-transition:leave="transition ease-in duration-150"
        x-transition:leave-start="opacity-100 translate-y-0 scale-100"
        x-transition:leave-end="opacity-0 -translate-y-2 scale-95"
        class="fixed top-16 right-4 sm:right-6 z-50 max-w-sm"
      >
        <div
          class="px-3.5 py-2.5 rounded-xl shadow-lg border backdrop-blur-md text-xs font-medium flex items-center gap-2.5"
          x-bind:class="{
            'bg-slate-900/95 text-white border-slate-700': toastType === 'info',
            'bg-emerald-950/95 text-emerald-100 border-emerald-700/70': toastType === 'success',
            'bg-red-950/95 text-red-100 border-red-700/70': toastType === 'error'
          }"
        >
          <i
            class="fas text-xs"
            x-bind:class="{
              'fa-info-circle text-sky-400': toastType === 'info',
              'fa-check-circle text-emerald-400': toastType === 'success',
              'fa-exclamation-circle text-red-400': toastType === 'error'
            }"
          ></i>
          <span x-text="toastMessage"></span>
        </div>
      </div>

      <form {...{'x-on:submit.prevent': 'submitForm'}} class="space-y-5">
        {/* Step 1: Multi-Source & Heterogeneous Node Workbench */}
        <section class="bg-white/95 dark:bg-[#111726]/95 rounded-2xl border border-slate-200/80 dark:border-slate-800/90 shadow-[0_1px_3px_rgba(15,23,42,0.03)] p-4 sm:p-5">
          <TextareaWithActions
            id="input"
            name="input"
            label={t('shareUrls')}
            variant="mono"
            highlightExpr="highlightInput(input)"
            textareaClass="h-[260px] min-h-[260px]"
            textareaAttrs={{
              'x-on:keydown': "handleEditorKeydown($event, 'input', 'input')"
            }}
            labelPrefix={
              <span class="w-6 h-6 rounded-md bg-primary-50 dark:bg-primary-950/70 text-primary-600 dark:text-primary-400 border border-primary-200/60 dark:border-primary-800/50 flex items-center justify-center">
                <i class="fas fa-layer-group text-[11px]"></i>
              </span>
            }
            model="input"
            placeholder={t('urlPlaceholder')}
            required
            labelActionsWrapperClass="flex flex-wrap items-center gap-1.5"
            labelActions={[
              {
                key: 'demo',
                icon: 'fas fa-flask text-[10px]',
                label: t('fillExample'),
                className:
                  'px-2.5 py-1 text-xs font-medium bg-slate-100/90 dark:bg-slate-800 text-slate-600 dark:text-slate-300 rounded-lg hover:bg-primary-50 dark:hover:bg-primary-950/60 hover:text-primary-600 dark:hover:text-primary-400 transition-colors flex items-center gap-1.5',
                attrs: {
                  'x-on:click': 'fillDemoNodes()'
                }
              },
              {
                key: 'line-comment',
                icon: 'fas fa-hashtag text-[10px]',
                label: lang === 'en-US' ? 'Line Comment' : '单行注释',
                hideLabelOnMobile: true,
                title: lang === 'en-US' ? 'Toggle single-line comment (Cmd+/ or Ctrl+/)' : '切换选中行单行注释（快捷键 ⌘/ 或 Ctrl+/）',
                className:
                  'px-2.5 py-1 text-xs font-medium bg-slate-100/90 dark:bg-slate-800 text-slate-600 dark:text-slate-300 rounded-lg hover:bg-slate-200/80 dark:hover:bg-slate-700 transition-colors flex items-center gap-1.5',
                attrs: {
                  'x-on:click': "toggleLineComment('input', 'input')"
                }
              },
              {
                key: 'block-comment',
                icon: 'fas fa-code text-[10px]',
                label: lang === 'en-US' ? 'Block /* */' : '多行注释',
                hideLabelOnMobile: true,
                title: lang === 'en-US' ? 'Toggle /* ... */ block comment (Shift+Alt+A)' : '切换 /* ... */ 多行块注释（快捷键 Shift+Alt+A 或 ⌘⇧/）',
                className:
                  'px-2.5 py-1 text-xs font-medium bg-slate-100/90 dark:bg-slate-800 text-slate-600 dark:text-slate-300 rounded-lg hover:bg-slate-200/80 dark:hover:bg-slate-700 transition-colors flex items-center gap-1.5',
                attrs: {
                  'x-on:click': "toggleBlockComment('input', 'input')"
                }
              },
              {
                key: 'dedupe',
                icon: 'fas fa-wand-magic-sparkles text-[10px]',
                label: t('cleanDedupe'),
                hideLabelOnMobile: true,
                className:
                  'px-2.5 py-1 text-xs font-medium bg-slate-100/90 dark:bg-slate-800 text-slate-600 dark:text-slate-300 rounded-lg hover:bg-slate-200/80 dark:hover:bg-slate-700 transition-colors flex items-center gap-1.5',
                attrs: {
                  'x-on:click': 'cleanAndDedupeInput()',
                  'x-show': 'input && input.trim().length > 0'
                }
              },
              {
                key: 'paste',
                icon: 'fas fa-paste text-[10px]',
                label: t('paste'),
                className:
                  'px-2.5 py-1 text-xs font-medium bg-slate-100/90 dark:bg-slate-800 text-slate-600 dark:text-slate-300 rounded-lg hover:bg-primary-50 dark:hover:bg-primary-950/60 hover:text-primary-600 dark:hover:text-primary-400 transition-colors flex items-center gap-1.5',
                title: t('paste'),
                attrs: {
                  'x-on:click': "navigator.clipboard.readText().then(text => input = text).catch(() => {})"
                }
              },
              {
                key: 'clear',
                icon: 'fas fa-times text-[10px]',
                label: t('clear'),
                hideLabelOnMobile: true,
                className:
                  'px-2.5 py-1 text-xs font-medium bg-slate-100/90 dark:bg-slate-800 text-slate-500 dark:text-slate-400 rounded-lg hover:bg-red-50 dark:hover:bg-red-950/50 hover:text-red-600 dark:hover:text-red-400 transition-colors flex items-center gap-1.5',
                title: t('clear'),
                attrs: {
                  'x-on:click': "input = ''",
                  'x-show': 'input'
                }
              }
            ]}
          >
            {/* Live Local Protocol / Source & Comment Status Bar */}
            <div class="pt-2 flex flex-wrap items-center justify-between gap-2">
              <div x-show="getDetectedBadges().length === 0 && !getInputCommentStatus().hasComments" class="flex flex-wrap items-center gap-1.5">
                {SUPPORTED_PROTOCOL_TAGS.map((tag) => (
                  <span class="px-2 py-0.5 rounded-md text-[11px] font-mono text-slate-400 dark:text-slate-500 bg-slate-100/70 dark:bg-slate-800/50">
                    {tag}
                  </span>
                ))}
              </div>

              <div x-cloak x-show="getDetectedBadges().length > 0 || getInputCommentStatus().hasComments" class="flex flex-wrap items-center gap-1.5">
                <span x-show="getDetectedBadges().length > 0" class="text-[11px] text-slate-400 dark:text-slate-500 mr-0.5">已识别输入:</span>
                <template x-for="badge in getDetectedBadges()" x-bind:key="badge.label">
                  <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium bg-primary-50/90 dark:bg-primary-950/60 text-primary-700 dark:text-primary-300 border border-primary-200/60 dark:border-primary-800/50 font-mono tabular-nums">
                    <span x-text="badge.label"></span>
                    <span class="opacity-70" x-show="badge.count > 1" x-text="'×' + badge.count"></span>
                  </span>
                </template>
                <span
                  x-show="getInputCommentStatus().hasComments && !getInputCommentStatus().hasUnclosedBlock"
                  class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-mono text-slate-500 dark:text-slate-400 bg-slate-100/80 dark:bg-slate-800/70 border border-slate-200/70 dark:border-slate-700/60"
                >
                  <span x-text="getInputCommentStatus().onlyComments ? '当前仅含注释（未启用有效源）' : '注释已自动忽略'"></span>
                </span>
                <span
                  x-show="getInputCommentStatus().hasUnclosedBlock"
                  class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200/80 dark:border-amber-800/60"
                >
                  <i class="fas fa-triangle-exclamation text-[10px]"></i>
                  <span>存在未闭合的 /* 多行注释</span>
                </span>
              </div>

              <span x-cloak x-show="parsingUrl" class="text-[11px] text-primary-600 dark:text-primary-400 flex items-center gap-1">
                <i class="fas fa-circle-notch fa-spin text-[10px]"></i>
                <span>正在还原已有订阅配置…</span>
              </span>
            </div>
          </TextareaWithActions>
        </section>

        {/* Step 2: Clean Segmented Mode Cards */}
        <section class="bg-white/95 dark:bg-[#111726]/95 rounded-2xl border border-slate-200/80 dark:border-slate-800/90 shadow-[0_1px_3px_rgba(15,23,42,0.03)] p-4 sm:p-5">
          <div class="flex items-center justify-between mb-3">
            <label for="clash-mode" class="text-sm font-semibold text-slate-800 dark:text-slate-100 flex items-center gap-2">
              <span class="w-6 h-6 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center">
                <i class="fas fa-sitemap text-[11px]"></i>
              </span>
              <span>订阅聚合模式</span>
            </label>
            <select id="clash-mode" x-model="clashMode" class="sr-only" aria-label="Clash 配置模式">
              <option value="standard">标准转换（4 端通用）</option>
              <option value="inline">完整节点（纯净节点池）</option>
            </select>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              x-on:click="clashMode = 'standard'"
              x-bind:class="clashMode === 'standard'
                ? 'border-primary-500 bg-primary-50/50 dark:bg-primary-950/30 ring-1 ring-primary-500/40'
                : 'border-slate-200/80 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 bg-slate-50/40 dark:bg-slate-900/30'"
              class="text-left p-3 rounded-xl border transition-all duration-150 flex flex-col justify-between gap-1"
            >
              <div class="flex items-center justify-between w-full">
                <span class="text-xs font-semibold text-slate-900 dark:text-white">标准多端转换</span>
                <span class="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-200/70 dark:bg-slate-800 text-slate-600 dark:text-slate-300">4 端通用</span>
              </div>
              <p class="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                同时生成 Clash、Sing-Box、Surge 与 Xray 订阅，支持规则集定制
              </p>
            </button>

            <button
              type="button"
              x-on:click="clashMode = 'inline'"
              x-bind:class="clashMode === 'inline'
                ? 'border-primary-500 bg-primary-50/50 dark:bg-primary-950/30 ring-1 ring-primary-500/40'
                : 'border-slate-200/80 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 bg-slate-50/40 dark:bg-slate-900/30'"
              class="text-left p-3 rounded-xl border transition-all duration-150 flex flex-col justify-between gap-1"
            >
              <div class="flex items-center justify-between w-full">
                <span class="text-xs font-semibold text-slate-900 dark:text-white">完整节点（纯净节点池）</span>
                <span class="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-200/70 dark:bg-slate-800 text-slate-600 dark:text-slate-300">本地覆写适用</span>
              </div>
              <p class="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                全量展开多源订阅与异构手工节点，剥离上游 DNS/TUN/冗余组污染
              </p>
            </button>
          </div>

          <p x-cloak x-show="clashMode === 'inline'" class="mt-2.5 text-xs text-slate-500 dark:text-slate-400">
            完整展开节点并保持原有节点名称以便溯源（仅跨源重名追加序号）；分流策略与网络参数交由客户端本地覆写接管。
          </p>

          {/* Dynamic Expiry Filtering, Lossless Deduplication & Node Exclusion Controls */}
          <div class="mt-3.5 pt-3.5 border-t border-slate-200/70 dark:border-slate-800/80 space-y-2.5">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div class="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs">
                <label class="inline-flex items-center gap-2 cursor-pointer select-none text-slate-700 dark:text-slate-300" title="客户端每次刷新固定短链时，服务端实时剥离套餐到期、剩余流量、官网续费等假节点">
                  <input type="checkbox" x-model="filterInfoNodes" class="w-3.5 h-3.5 rounded border-slate-300 dark:border-slate-600 text-primary-600 focus:ring-primary-500" />
                  <span class="font-medium">动态过滤到期/流量提示占位节点</span>
                </label>

                <label class="inline-flex items-center gap-2 cursor-pointer select-none text-slate-700 dark:text-slate-300" title="对比完整握手参数（含 Reality sid/pbk、SSR 参数、住宅账号等）无损去重，防止占位节点吞真节点并保留跨地区 Anycast 标签">
                  <input type="checkbox" x-model="dedupeNodes" class="w-3.5 h-3.5 rounded border-slate-300 dark:border-slate-600 text-primary-600 focus:ring-primary-500" />
                  <span class="font-medium">无损合并同参数重复节点</span>
                </label>
              </div>

              <button
                type="button"
                x-on:click="showExcludeEditor = !showExcludeEditor"
                class="px-2.5 py-1 rounded-lg text-xs font-medium transition-colors flex items-center gap-1.5 border"
                x-bind:class="getExcludeLineCount() > 0
                  ? 'bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border-rose-200/80 dark:border-rose-800/70'
                  : 'bg-slate-50 dark:bg-slate-900/60 text-slate-600 dark:text-slate-300 border-slate-200/80 dark:border-slate-800 hover:bg-slate-100'"
              >
                <i class="fas fa-ban text-[10px]"></i>
                <span x-text="getExcludeLineCount() > 0 ? ('动态屏蔽节点 (' + getExcludeLineCount() + ')') : '排除失效节点规则'"></span>
              </button>
            </div>

            <div x-cloak x-show="showExcludeEditor" class="p-3 rounded-xl bg-slate-50/80 dark:bg-slate-900/50 border border-slate-200/70 dark:border-slate-800 space-y-1.5">
              <div class="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                <span>每行一条关键词、正则或 <code class="font-mono">exact:精确节点名</code>（支持 <code class="font-mono">// # ;</code> 与 <code class="font-mono">/* */</code> 注释，随固定短链动态生效）</span>
                <div class="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    x-on:click="toggleLineComment('excludeNodes', 'excludeNodesEditor')"
                    class="text-slate-500 dark:text-slate-400 hover:text-primary-600 dark:hover:text-primary-400"
                    title="切换单行注释 (⌘/ 或 Ctrl+/)"
                  >
                    单行注释
                  </button>
                  <button
                    type="button"
                    x-on:click="toggleBlockComment('excludeNodes', 'excludeNodesEditor')"
                    class="text-slate-500 dark:text-slate-400 hover:text-primary-600 dark:hover:text-primary-400"
                    title="切换 /* ... */ 多行注释 (Shift+Alt+A)"
                  >
                    多行注释
                  </button>
                  <button
                    type="button"
                    x-show="excludeNodes && excludeNodes.trim()"
                    x-on:click="excludeNodes = ''"
                    class="text-rose-600 dark:text-rose-400 hover:underline"
                  >
                    清空规则
                  </button>
                </div>
              </div>
              <TextareaWithActions
                id="excludeNodesEditor"
                name="excludeNodesEditor"
                model="excludeNodes"
                variant="mono"
                highlightExpr="highlightExclude(excludeNodes)"
                textareaClass="h-[96px] min-h-[84px]"
                textareaAttrs={{
                  'x-on:keydown': "handleEditorKeydown($event, 'excludeNodes', 'excludeNodesEditor')"
                }}
                placeholder={'# 支持单行与 /* ... */ 多行注释\n倍率|维护|测试\nexact:🇭🇰 香港失效节点 03'}
                preserveLabelSpace={false}
              />
            </div>
          </div>
          <div
            x-cloak
            x-show="validationMessage"
            role="status"
            class="mt-3 px-3 py-2 rounded-lg bg-amber-50/90 dark:bg-amber-950/40 border border-amber-200/80 dark:border-amber-800/60 text-xs text-amber-800 dark:text-amber-300 flex items-start gap-2"
          >
            <i class="fas fa-info-circle mt-0.5 text-amber-500"></i>
            <span x-text="validationMessage"></span>
          </div>
        </section>

        {/* Step 3: Compact Tabbed Advanced Drawer (Standard Mode) */}
        <section x-show="clashMode === 'standard'" class="bg-white/95 dark:bg-[#111726]/95 rounded-2xl border border-slate-200/80 dark:border-slate-800/90 shadow-[0_1px_3px_rgba(15,23,42,0.03)] overflow-hidden">
          <button
            type="button"
            class="w-full px-4 sm:px-5 py-3.5 flex items-center justify-between text-left hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
            x-on:click="showAdvanced = !showAdvanced"
          >
            <div class="flex items-center gap-2.5">
              <span class="w-6 h-6 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center">
                <i class="fas fa-sliders-h text-[11px]"></i>
              </span>
              <span class="text-sm font-semibold text-slate-800 dark:text-slate-100">{t('advancedOptions')}</span>
              <div class="hidden sm:flex items-center gap-1.5 ml-1">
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

                <div class="pt-2 border-t border-slate-200/70 dark:border-slate-800">
                  <label class="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">{t('UASettings')}</label>
                  <input
                    type="text"
                    x-model="customUA"
                    class="w-full px-3 py-1.5 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-primary-500/25 focus:border-primary-500"
                    placeholder="curl/7.74.0"
                  />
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
                    placeholder={lang === 'en-US' ? 'Paste custom base template (supports // # ; and /* */ comments)...' : '在此粘贴自定义基础配置模板（JSON / YAML / INI，支持 // # ; 单行与 /* */ 多行注释）…'}
                    variant="mono"
                    highlightExpr="highlightConfigEditor(configEditor, configType)"
                    textareaClass="h-[160px] min-h-[140px]"
                    textareaAttrs={{
                      'x-on:keydown': "handleEditorKeydown($event, 'configEditor', 'configEditor')"
                    }}
                    labelWrapperClass="flex items-center justify-end mb-1.5"
                    labelActionsWrapperClass="flex flex-wrap gap-1.5"
                    labelActions={[
                      {
                        key: 'cfg-line-comment',
                        icon: 'fas fa-hashtag text-[10px]',
                        label: lang === 'en-US' ? 'Line Comment' : '单行注释',
                        hideLabelOnMobile: true,
                        title: '切换单行注释 (⌘/ 或 Ctrl+/)',
                        className: 'px-2 py-1 text-xs font-medium bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-300 rounded hover:bg-gray-200 dark:hover:bg-gray-600 transition-colors flex items-center gap-1',
                        attrs: { 'x-on:click': "toggleLineComment('configEditor', 'configEditor')" }
                      },
                      {
                        key: 'cfg-block-comment',
                        icon: 'fas fa-code text-[10px]',
                        label: lang === 'en-US' ? 'Block /* */' : '多行注释',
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

                  <div class="flex justify-end gap-2 mt-3">
                    <button
                      type="button"
                      x-on:click="saveBaseConfig()"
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
        </section>

        {/* Action Toolbar */}
        <div class="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          <button
            type="submit"
            class="flex-1 py-3 px-5 bg-slate-900 hover:bg-slate-800 dark:bg-primary-600 dark:hover:bg-primary-500 text-white rounded-xl text-sm font-semibold shadow-sm transition-colors flex items-center justify-center gap-2 disabled:opacity-60"
            x-bind:disabled="loading"
          >
            <i class="fas text-xs" x-bind:class="loading ? 'fa-spinner fa-spin' : 'fa-bolt'"></i>
            <span x-text="loading ? processingText : convertText">{t('convert')}</span>
          </button>

          <button
            type="button"
            x-on:click="previewNodes()"
            x-bind:disabled="previewLoading || !input.trim()"
            class="py-3 px-4 bg-white dark:bg-[#111726] text-slate-700 dark:text-slate-200 border border-slate-200/90 dark:border-slate-700/80 rounded-xl text-sm font-medium hover:bg-slate-50 dark:hover:bg-slate-800/70 transition-colors flex items-center justify-center gap-2 disabled:opacity-50"
          >
            <i class="fas text-xs" x-bind:class="previewLoading ? 'fa-spinner fa-spin' : 'fa-magnifying-glass-chart'"></i>
            <span x-text={`previewLoading ? '${t('previewingNodes')}' : '${t('previewNodes')}'`}>{t('previewNodes')}</span>
          </button>

          <button
            type="button"
            x-on:click="localClashModalOpen = true"
            class="py-3 px-4 bg-white dark:bg-[#111726] text-slate-700 dark:text-slate-200 border border-slate-200/90 dark:border-slate-700/80 rounded-xl text-sm font-medium hover:bg-primary-50 dark:hover:bg-primary-950/40 hover:border-primary-300 dark:hover:border-primary-800 transition-colors flex items-center justify-center gap-2"
          >
            <span
              class="w-2 h-2 rounded-full"
              x-bind:class="localClashConnected ? 'bg-emerald-500 shadow-[0_0_0_3px_rgba(16,185,129,0.2)]' : 'bg-slate-300 dark:bg-slate-600'"
            ></span>
            <span>本地 Clash</span>
          </button>

          <button
            type="button"
            x-on:click="clearAll()"
            class="py-3 px-4 bg-white dark:bg-[#111726] text-slate-500 dark:text-slate-400 border border-slate-200/90 dark:border-slate-700/80 rounded-xl text-sm font-medium hover:text-red-600 dark:hover:text-red-400 hover:border-red-200 dark:hover:border-red-900/50 transition-colors flex items-center justify-center gap-1.5"
          >
            <i class="fas fa-rotate-left text-xs"></i>
            <span class="sm:hidden lg:inline">{t('clear')}</span>
          </button>
        </div>
      </form>

      {/* Multi-Protocol Merged Node Preview & Diagnostics Card */}
      <section
        x-cloak
        x-show="previewData"
        x-transition:enter="transition ease-out duration-200"
        x-transition:enter-start="opacity-0 translate-y-2"
        x-transition:enter-end="opacity-100 translate-y-0"
        class="bg-white/95 dark:bg-[#111726]/95 rounded-2xl border border-slate-200/80 dark:border-slate-800/90 shadow-[0_1px_3px_rgba(15,23,42,0.03)] p-4 sm:p-5 space-y-4"
      >
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div class="flex items-center gap-2.5">
            <span class="w-7 h-7 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 border border-emerald-200/60 dark:border-emerald-800/60 flex items-center justify-center">
              <i class="fas fa-network-wired text-xs"></i>
            </span>
            <div>
              <h3 class="text-sm font-semibold text-slate-900 dark:text-white flex flex-wrap items-center gap-2">
                <span>节点合并概览与源体检</span>
                <span class="px-2 py-0.5 rounded-full text-xs font-mono tabular-nums bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200" x-text="(previewData?.nodeCount || 0) + ' 个有效节点'"></span>
                <span
                  x-show="getRemovableProblemSources().length > 0"
                  class="px-2 py-0.5 rounded-full text-xs font-medium bg-red-50 dark:bg-red-950/60 text-red-600 dark:text-red-400 border border-red-200/70 dark:border-red-800/60"
                  x-text="getRemovableProblemSources().length + ' 个异常源可清理'"
                ></span>
              </h3>
            </div>
          </div>

          <div class="flex flex-wrap items-center gap-2">
            <button
              type="button"
              x-show="getRemovableProblemSources().length > 0"
              x-on:click="removeProblemSources(true)"
              class="px-2.5 py-1 rounded-lg text-xs font-semibold bg-red-600 hover:bg-red-500 text-white transition-colors flex items-center gap-1.5"
            >
              <i class="fas fa-broom text-[11px]"></i>
              <span x-text="'一键剔除异常源 (' + getRemovableProblemSources().length + ')'"></span>
            </button>
            <button
              type="button"
              x-show="getDeadRemovableNodes().length > 0"
              x-on:click="removeDeadProbedNodes()"
              class="px-2.5 py-1 rounded-lg text-xs font-semibold bg-rose-600 hover:bg-rose-500 text-white transition-colors flex items-center gap-1.5"
            >
              <i class="fas fa-trash-can text-[11px]"></i>
              <span x-text="'剔除实测死节点 (' + getDeadRemovableNodes().length + ')'"></span>
            </button>
            <button
              type="button"
              x-show="previewData?.nodes?.length > 0"
              x-on:click="probeNodesViaLocalClash()"
              x-bind:disabled="localClashProbing"
              class="px-2.5 py-1 rounded-lg text-xs font-medium bg-primary-50 dark:bg-primary-950/60 text-primary-700 dark:text-primary-300 border border-primary-200/70 dark:border-primary-800/60 hover:bg-primary-100 transition-colors flex items-center gap-1.5 disabled:opacity-50"
              title="通过本机运行中的 Clash / Mihomo 外部控制接口对各节点发起真实握手延迟探测"
            >
              <i class="fas text-[10px]" x-bind:class="localClashProbing ? 'fa-spinner fa-spin' : 'fa-heart-pulse'"></i>
              <span x-text="localClashProbing ? '本机测活中…' : '本机 Clash 测活'"></span>
            </button>
            <button
              type="button"
              x-show="previewData?.nodes?.length > 0"
              x-on:click="showPreviewNodesTable = !showPreviewNodesTable"
              class="px-2.5 py-1 rounded-lg text-xs font-medium bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
              x-text="showPreviewNodesTable ? '收起节点列表' : '查看节点清单'"
            ></button>
            <button
              type="button"
              x-on:click="previewData = null"
              class="w-7 h-7 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
              aria-label={lang === 'en-US' ? 'Close preview' : '关闭预览'}
            >
              <i class="fas fa-times text-xs"></i>
            </button>
          </div>
        </div>

        {/* Per-Source Health & Precision Removal Panel */}
        <div x-show="previewData?.sources?.length > 0" class="space-y-1.5">
          <div class="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
            <span>输入源健康诊断（点击源可按源筛选节点，失效或到期源可一键精准剔除）</span>
            <button
              type="button"
              x-show="selectedSourceFilter > 0"
              x-on:click="selectedSourceFilter = 0"
              class="text-primary-600 dark:text-primary-400 hover:underline font-medium"
            >
              显示全部来源节点
            </button>
          </div>
          <div class="max-h-44 overflow-y-auto thin-scroll space-y-1.5 pr-0.5">
            <template x-for="src in (previewData?.sources || [])" x-bind:key="src.index">
              <div
                class="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl border text-xs transition-colors"
                x-bind:class="{
                  'border-red-200/80 dark:border-red-900/70 bg-red-50/60 dark:bg-red-950/30': src.status === 'failed',
                  'border-amber-200/80 dark:border-amber-800/70 bg-amber-50/60 dark:bg-amber-950/30': src.status === 'info_only',
                  'border-primary-300 dark:border-primary-700 bg-primary-50/50 dark:bg-primary-950/30': src.status === 'ok' && selectedSourceFilter === src.index,
                  'border-slate-200/70 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/40': src.status === 'ok' && selectedSourceFilter !== src.index
                }"
              >
                <button
                  type="button"
                  x-on:click="selectedSourceFilter = (selectedSourceFilter === src.index ? 0 : src.index); if (src.nodeCount > 0) showPreviewNodesTable = true"
                  class="flex flex-wrap items-center gap-2 text-left min-w-0 flex-1"
                >
                  <span class="font-mono text-[11px] px-1.5 py-0.5 rounded bg-slate-200/80 dark:bg-slate-800 text-slate-700 dark:text-slate-300 tabular-nums" x-text="'#' + src.index"></span>
                  <span class="text-[11px] font-medium text-slate-500 dark:text-slate-400" x-text="src.kindLabel"></span>
                  <span class="font-mono text-slate-800 dark:text-slate-200 truncate max-w-[220px] sm:max-w-xs" x-text="getSourceSnippet(src)"></span>
                  <span class="text-[10px] font-mono text-slate-400" x-text="src.startLine === src.endLine ? ('L' + src.startLine) : ('L' + src.startLine + '-L' + src.endLine)"></span>
                </button>

                <div class="flex items-center gap-2 shrink-0">
                  <span
                    x-show="src.status === 'ok'"
                    class="px-2 py-0.5 rounded-md text-[11px] font-mono bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200/60 dark:border-emerald-800/50 tabular-nums"
                    x-text="src.nodeCount + ' 节点' + (src.infoNodeCount > 0 ? ' (含 ' + src.infoNodeCount + ' 提示)' : '')"
                  ></span>
                  <span
                    x-show="src.status === 'info_only'"
                    class="px-2 py-0.5 rounded-md text-[11px] bg-amber-100/80 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300"
                    x-text="src.reason || '疑似到期/仅占位节点'"
                  ></span>
                  <span
                    x-show="src.status === 'failed'"
                    class="px-2 py-0.5 rounded-md text-[11px] bg-red-100/80 dark:bg-red-950/70 text-red-700 dark:text-red-300"
                    x-text="src.reason || '失效'"
                  ></span>
                  <button
                    type="button"
                    x-on:click="removeSingleSource(src)"
                    class="px-2 py-0.5 rounded-md text-[11px] font-medium border transition-colors"
                    x-bind:class="src.status === 'ok'
                      ? 'bg-white dark:bg-slate-800 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-700 hover:text-red-600 dark:hover:text-red-400 hover:border-red-200'
                      : 'bg-red-50 dark:bg-red-950/60 text-red-600 dark:text-red-300 border-red-200 dark:border-red-800/70 hover:bg-red-100'"
                  >
                    移除
                  </button>
                </div>
              </div>
            </template>
          </div>
        </div>

        {/* Protocol & Region Breakdown Chips */}
        <div class="flex flex-wrap gap-1.5" x-show="previewData && Object.keys(previewData.protocolCounts || {}).length > 0">
          <template x-for="[proto, cnt] in Object.entries(previewData?.protocolCounts || {})" x-bind:key="proto">
            <span class="px-2.5 py-1 rounded-lg text-xs font-mono bg-primary-50/80 dark:bg-primary-950/50 text-primary-700 dark:text-primary-300 border border-primary-200/60 dark:border-primary-800/50 tabular-nums">
              <span x-text="proto"></span>
              <span class="ml-1 opacity-75" x-text="'×' + cnt"></span>
            </span>
          </template>
          <template x-for="[reg, cnt] in Object.entries(previewData?.regionCounts || {})" x-bind:key="reg">
            <span class="px-2.5 py-1 rounded-lg text-xs font-mono bg-slate-100/90 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 tabular-nums">
              <span x-text="reg"></span>
              <span class="ml-1 opacity-70" x-text="'×' + cnt"></span>
            </span>
          </template>
        </div>

        {/* Compatibility & Source Warnings */}
        <template x-if="previewData?.warnings?.length > 0">
          <div class="p-3 rounded-xl bg-amber-50/80 dark:bg-amber-950/35 border border-amber-200/70 dark:border-amber-800/50 space-y-1">
            <template x-for="(warn, wIdx) in previewData.warnings" x-bind:key="wIdx">
              <p class="text-xs text-amber-800 dark:text-amber-300 flex items-start gap-2">
                <i class="fas fa-triangle-exclamation text-[11px] mt-0.5 text-amber-500"></i>
                <span x-text="warn"></span>
              </p>
            </template>
          </div>
        </template>

        {/* Redacted Node Table with Search & Precision Removal */}
        <div x-cloak x-show="showPreviewNodesTable && previewData?.nodes?.length > 0" class="border border-slate-200/80 dark:border-slate-800 rounded-xl overflow-hidden">
          <div class="px-3 py-2 bg-slate-50/80 dark:bg-slate-900/60 border-b border-slate-200/70 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <div class="relative flex-1 min-w-[180px]">
              <i class="fas fa-search text-[11px] text-slate-400 absolute left-2.5 top-2"></i>
              <input
                type="text"
                x-model="nodeSearchQuery"
                placeholder="按节点名、协议、地区检索定位…"
                class="w-full pl-7 pr-3 py-1 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 focus:outline-none focus:border-primary-500"
              />
            </div>
            <span class="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums" x-text="'匹配 ' + getFilteredPreviewNodes().length + ' 项'"></span>
          </div>
          <div class="max-h-64 overflow-y-auto thin-scroll">
            <table class="w-full text-left border-collapse text-xs">
              <thead class="bg-slate-50 dark:bg-slate-900/90 text-slate-500 dark:text-slate-400 sticky top-0">
                <tr>
                  <th class="py-2 px-3 font-medium">#</th>
                  <th class="py-2 px-3 font-medium">节点名称</th>
                  <th class="py-2 px-3 font-medium">协议</th>
                  <th class="py-2 px-3 font-medium">地区</th>
                  <th class="py-2 px-3 font-medium">来源</th>
                  <th class="py-2 px-3 font-medium text-right">操作</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-100 dark:divide-slate-800/70 font-mono">
                <template x-for="(node, nIdx) in getFilteredPreviewNodes()" x-bind:key="nIdx">
                  <tr class="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                    <td class="py-1.5 px-3 text-slate-400 tabular-nums" x-text="nIdx + 1"></td>
                    <td class="py-1.5 px-3 font-sans font-medium text-slate-800 dark:text-slate-200 max-w-[220px]">
                      <div class="flex items-center gap-1.5">
                        <span class="truncate" x-text="node.name"></span>
                        <span x-show="node.isInfoHint" class="shrink-0 px-1.5 py-0.5 rounded text-[10px] bg-amber-100 dark:bg-amber-950/70 text-amber-700 dark:text-amber-300">提示占位</span>
                        <span
                          x-show="nodeDelayMap[node.name] === 'testing'"
                          class="shrink-0 px-1.5 py-0.5 rounded text-[10px] font-mono bg-slate-100 dark:bg-slate-800 text-slate-500"
                        >测速中…</span>
                        <span
                          x-show="typeof nodeDelayMap[node.name] === 'number' && nodeDelayMap[node.name] > 0"
                          class="shrink-0 px-1.5 py-0.5 rounded text-[10px] font-mono tabular-nums"
                          x-bind:class="nodeDelayMap[node.name] < 350 ? 'bg-emerald-50 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300' : 'bg-amber-50 dark:bg-amber-950/70 text-amber-700 dark:text-amber-300'"
                          x-text="nodeDelayMap[node.name] + 'ms'"
                        ></span>
                        <span
                          x-show="nodeDelayMap[node.name] === -1"
                          class="shrink-0 px-1.5 py-0.5 rounded text-[10px] font-mono bg-red-100 dark:bg-red-950/70 text-red-700 dark:text-red-300"
                        >超时不通</span>
                      </div>
                    </td>
                    <td class="py-1.5 px-3">
                      <span class="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-[11px]" x-text="node.protocol"></span>
                    </td>
                    <td class="py-1.5 px-3 text-slate-600 dark:text-slate-400" x-text="node.region"></td>
                    <td class="py-1.5 px-3 text-slate-500 dark:text-slate-400 text-[11px]" x-text="node.sourceIndex ? ('#' + node.sourceIndex) : '-'"></td>
                    <td class="py-1.5 px-3 text-right font-sans">
                      <button
                        type="button"
                        x-show="node.removableSingle"
                        x-on:click="removeSingleNode(node)"
                        class="px-2 py-0.5 rounded text-[11px] text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50 transition-colors"
                      >
                        移除该行
                      </button>
                      <div x-show="!node.removableSingle" class="inline-flex items-center gap-1">
                        <button
                          type="button"
                          x-on:click="excludeSingleNode(node)"
                          class="px-2 py-0.5 rounded text-[11px] text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 transition-colors"
                          title="将该远程订阅内的节点加入动态屏蔽名单"
                        >
                          屏蔽节点
                        </button>
                        <button
                          type="button"
                          x-show="node.sourceIndex"
                          x-on:click="removeSingleNode(node)"
                          class="px-1.5 py-0.5 rounded text-[11px] text-slate-500 dark:text-slate-400 hover:text-primary-600 dark:hover:text-primary-400 transition-colors"
                        >
                          定位源
                        </button>
                      </div>
                    </td>
                  </tr>
                </template>
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* Results & Fixed Subscription Publishing Card */}
      <section
        id="subscription-results"
        x-cloak
        x-show="generatedLinks"
        x-data="{ copied: null }"
        x-transition:enter="transition ease-out duration-250"
        x-transition:enter-start="opacity-0 translate-y-3"
        x-transition:enter-end="opacity-100 translate-y-0"
        class="bg-white/95 dark:bg-[#111726]/95 rounded-2xl border border-slate-200/80 dark:border-slate-800/90 shadow-[0_1px_3px_rgba(15,23,42,0.03)] p-4 sm:p-5 space-y-5"
      >
        {/* Header + Inline Fixed Short Link Publisher */}
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-200/70 dark:border-slate-800">
          <div class="flex items-center gap-2.5">
            <span class="w-7 h-7 rounded-lg bg-primary-50 dark:bg-primary-950/70 text-primary-600 dark:text-primary-400 border border-primary-200/60 dark:border-primary-800/50 flex items-center justify-center">
              <i class="fas fa-link text-xs"></i>
            </span>
            <div>
              <h2 class="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                <span>{t('subscriptionLinks')}</span>
                <span
                  class="px-2 py-0.5 rounded-full text-[11px] font-medium"
                  x-bind:class="shortenedLinks ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 border border-emerald-200/60 dark:border-emerald-800/50' : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'"
                  x-text="shortenedLinks ? '固定短链（客户端可直接导入）' : '实时长链接'"
                ></span>
              </h2>
              <p class="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                生成固定短链后，后续增删节点保留同一代码重新发布即可原址更新，无需修改客户端订阅地址。
              </p>
            </div>
          </div>
        </div>

        {/* Short Link Control Bar */}
        <div class="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 p-3 rounded-xl bg-slate-50/80 dark:bg-slate-900/50 border border-slate-200/70 dark:border-slate-800">
          <div class="flex-1 flex items-center gap-2">
            <span class="text-xs font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap">{t('customShortCode')}:</span>
            <input
              type="text"
              x-model="customShortCode"
              placeholder="留空自动生成随机安全短码（私有模式须 24–128 位）"
              class="w-full px-3 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/90 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-primary-500/25 focus:border-primary-500"
            />
            <button
              type="button"
              x-on:click="generateRandomShortCode()"
              class="px-2.5 py-1.5 rounded-lg text-xs font-medium bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0"
              title="生成全新 32 位随机安全短码（用于新建或轮换令牌）"
            >
              随机短码
            </button>
          </div>
          <button
            type="button"
            x-on:click="shortenedLinks ? shortenedLinks = null : shortenLinks()"
            x-bind:disabled="!shortenedLinks && shortening"
            class="px-4 py-1.5 rounded-lg text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 shrink-0"
            x-bind:class="shortenedLinks
              ? 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-100'
              : 'bg-primary-600 hover:bg-primary-500 text-white disabled:opacity-50'"
          >
            <i class="fas text-[11px]" x-bind:class="shortenedLinks ? 'fa-expand-alt' : (shortening ? 'fa-spinner fa-spin' : 'fa-bolt')"></i>
            <span x-text="shortenedLinks ? showFullLinksText : (shortening ? shorteningText : shortenLinksText)"></span>
          </button>
        </div>

        {/* Subscription Link Items */}
        <div class="space-y-3">
          {LINK_FIELDS.map((field) => (
            <div key={field.key} x-show={`generatedLinks?.${field.key}`} class="p-3 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/40 dark:bg-[#0c111d]/70 space-y-2">
              <div class="flex items-center justify-between gap-2">
                <div class="flex items-center gap-2">
                  <span class={`px-1.5 py-0.5 text-[10px] font-mono font-semibold rounded border ${field.accent}`}>
                    {field.badge}
                  </span>
                  <span class="text-xs font-semibold text-slate-800 dark:text-slate-200">{t(field.labelKey)}</span>
                </div>

                <div class="flex items-center gap-1">
                  <button
                    type="button"
                    x-on:click={`navigator.clipboard.writeText((shortenedLinks || generatedLinks)?.${field.key}); copied = '${field.key}'; notify('${t('copied')}', 'success'); setTimeout(() => copied = null, 2000)`}
                    class="px-2.5 py-1 rounded-md text-xs font-medium transition-colors flex items-center gap-1"
                    x-bind:class={`copied === '${field.key}'
                      ? 'bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300'
                      : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200/80 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700'`}
                  >
                    <i class="fas text-[10px]" x-bind:class={`copied === '${field.key}' ? 'fa-check' : 'fa-copy'`}></i>
                    <span x-text={`copied === '${field.key}' ? '${t('copied')}' : '复制'`}></span>
                  </button>

                  <button
                    type="button"
                    x-on:click={`openQrModal('${t(field.labelKey)}', '${field.key}')`}
                    class="px-2.5 py-1 rounded-md text-xs font-medium bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200/80 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors flex items-center gap-1"
                    title="二维码扫码导入（未转短链时将自动生成短链）"
                  >
                    <i class="fas fa-qrcode text-xs"></i>
                    <span class="hidden sm:inline">二维码</span>
                  </button>

                  {field.clientScheme ? (
                    <button
                      type="button"
                      x-on:click={`importToClient('${field.key}')`}
                      class="px-2.5 py-1 rounded-md text-xs font-medium bg-primary-600 hover:bg-primary-500 text-white transition-colors inline-flex items-center gap-1"
                      title="一键唤起本地客户端导入（自动短链防截断）"
                    >
                      <i class="fas fa-bolt text-[10px]"></i>
                      <span>{field.key === 'clash' ? '导入 Clash' : '一键导入'}</span>
                    </button>
                  ) : null}

                  {field.key === 'clash' ? (
                    <button
                      type="button"
                      x-on:click="importToClient('clash', 'flclash')"
                      class="px-2 py-1 rounded-md text-xs font-medium bg-primary-50 dark:bg-primary-950/60 text-primary-700 dark:text-primary-300 border border-primary-200/70 dark:border-primary-800/60 hover:bg-primary-100 transition-colors inline-flex items-center gap-1"
                      title="一键唤起 FlClash 导入订阅"
                    >
                      <span>FlClash</span>
                    </button>
                  ) : null}

                  {field.key === 'clash' ? (
                    <button
                      type="button"
                      x-on:click="localClashModalOpen = true"
                      class="px-2 py-1 rounded-md text-xs font-medium bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200/70 dark:border-emerald-800/60 hover:bg-emerald-100 transition-colors inline-flex items-center gap-1"
                      title="直连本地 Clash / Mihomo 控制接口推送热加载"
                    >
                      <i class="fas fa-plug text-[10px]"></i>
                      <span class="hidden sm:inline">直连本地</span>
                    </button>
                  ) : null}

                  <a
                    x-bind:href={`(shortenedLinks || generatedLinks)?.${field.key}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    class="px-2 py-1 rounded-md text-xs bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200/80 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors"
                    title="预览 / 下载配置"
                  >
                    <i class="fas fa-arrow-up-right-from-square text-[11px]"></i>
                  </a>
                </div>
              </div>

              <input
                type="text"
                readonly
                x-on:click="$el.select()"
                x-bind:value={`shortenedLinks ? shortenedLinks?.${field.key} : generatedLinks?.${field.key}`}
                class="w-full px-3 py-1.5 rounded-lg border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-[#090d16] font-mono text-xs focus:outline-none focus:border-primary-500 transition-colors"
                x-bind:class="shortenedLinks ? 'text-primary-600 dark:text-primary-400 font-medium' : 'text-slate-600 dark:text-slate-400'"
              />
            </div>
          ))}
        </div>
      </section>

      {/* Enhanced Multi-Mode QR Code Modal */}
      <div
        x-cloak
        x-show="qrModalOpen"
        {...{ 'x-on:keydown.escape.window': 'qrModalOpen = false' }}
        class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs"
      >
        <div
          {...{ 'x-on:click.outside': 'qrModalOpen = false' }}
          class="bg-white dark:bg-[#111726] border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xl max-w-sm w-full p-5 text-center space-y-3.5"
        >
          <div class="flex items-center justify-between">
            <h3 class="text-sm font-semibold text-slate-900 dark:text-white" x-text="qrModalTitle + ' · 扫码导入'"></h3>
            <button type="button" x-on:click="qrModalOpen = false" class="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200">
              <i class="fas fa-times text-sm"></i>
            </button>
          </div>

          <div x-show="qrModalFieldKey !== 'xray'" class="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800/90 text-xs">
            <button
              type="button"
              x-on:click="updateQrModalMode('raw')"
              x-bind:class="qrModalMode === 'raw' ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white font-semibold shadow-xs' : 'text-slate-500 dark:text-slate-400'"
              class="py-1.5 px-2 rounded-lg transition-all"
            >
              订阅直链（App 内扫）
            </button>
            <button
              type="button"
              x-on:click="updateQrModalMode('scheme')"
              x-bind:class="qrModalMode !== 'raw' ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white font-semibold shadow-xs' : 'text-slate-500 dark:text-slate-400'"
              class="py-1.5 px-2 rounded-lg transition-all"
            >
              系统相机唤起 App
            </button>
          </div>

          <div x-show="qrModalFieldKey === 'clash' && qrModalMode !== 'raw'" class="flex items-center justify-center gap-1.5 text-[11px]">
            {[
              { id: 'scheme', label: 'clash://' },
              { id: 'flclash', label: 'flclash://' },
              { id: 'mihomo', label: 'mihomo://' }
            ].map((item) => (
              <button
                type="button"
                key={item.id}
                x-on:click={`updateQrModalMode('${item.id}')`}
                x-bind:class={`qrModalMode === '${item.id}' ? 'bg-primary-50 dark:bg-primary-950/70 text-primary-700 dark:text-primary-300 border-primary-300 dark:border-primary-700' : 'bg-slate-50 dark:bg-slate-800 text-slate-500 border-slate-200 dark:border-slate-700'`}
                class="px-2 py-0.5 rounded-md border font-mono"
              >
                {item.label}
              </button>
            ))}
          </div>

          <div class="bg-white p-3.5 rounded-xl border border-slate-200/80 inline-block mx-auto w-52 h-52 flex items-center justify-center" x-html="qrSvgHtml"></div>
          <p class="text-[11px] text-slate-500 dark:text-slate-400 font-mono break-all line-clamp-2" x-text="qrModalUrl"></p>

          <div class="flex items-center justify-center gap-2 pt-1">
            <button
              type="button"
              x-on:click="navigator.clipboard.writeText(qrModalUrl); notify('已复制二维码链接', 'success')"
              class="flex-1 py-1.5 px-3 rounded-lg text-xs font-medium bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
            >
              复制链接
            </button>
            <button
              type="button"
              x-on:click="downloadQrSvg()"
              class="flex-1 py-1.5 px-3 rounded-lg text-xs font-medium bg-primary-50 dark:bg-primary-950/60 text-primary-700 dark:text-primary-300 border border-primary-200/70 dark:border-primary-800/60 hover:bg-primary-100 transition-colors"
            >
              下载 SVG
            </button>
          </div>
        </div>
      </div>

      {/* Local Clash Direct Connection & Push Modal */}
      <div
        x-cloak
        x-show="localClashModalOpen"
        {...{ 'x-on:keydown.escape.window': 'localClashModalOpen = false' }}
        class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs"
      >
        <div
          {...{ 'x-on:click.outside': 'localClashModalOpen = false' }}
          class="bg-white dark:bg-[#111726] border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xl max-w-lg w-full p-5 space-y-4 text-left"
        >
          <div class="flex items-center justify-between">
            <div class="flex items-center gap-2">
              <span class="w-7 h-7 rounded-lg bg-primary-50 dark:bg-primary-950/70 text-primary-600 dark:text-primary-400 flex items-center justify-center">
                <i class="fas fa-plug text-xs"></i>
              </span>
              <h3 class="text-sm font-semibold text-slate-900 dark:text-white">直连本地 Clash 软件导入与测活</h3>
            </div>
            <button type="button" x-on:click="localClashModalOpen = false" class="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200">
              <i class="fas fa-times text-sm"></i>
            </button>
          </div>

          <div class="p-3.5 rounded-xl bg-slate-50/80 dark:bg-slate-900/50 border border-slate-200/70 dark:border-slate-800 space-y-3">
            <div class="text-xs font-semibold text-slate-800 dark:text-slate-200">1. 一键唤起客户端添加远程订阅（推荐持久化，自动转固定短链）</div>
            <div class="flex flex-wrap gap-2">
              <button
                type="button"
                x-on:click="(!generatedLinks ? submitForm() : Promise.resolve()).then(() => importToClient('clash'))"
                class="px-3 py-1.5 rounded-lg text-xs font-semibold bg-primary-600 hover:bg-primary-500 text-white transition-colors flex items-center gap-1.5"
              >
                <i class="fas fa-bolt text-[11px]"></i>
                <span>唤起 Clash Party / Verge</span>
              </button>
              <button
                type="button"
                x-on:click="(!generatedLinks ? submitForm() : Promise.resolve()).then(() => importToClient('clash', 'mihomo'))"
                class="px-3 py-1.5 rounded-lg text-xs font-medium bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 transition-colors"
              >
                唤起 Mihomo Party
              </button>
              <button
                type="button"
                x-on:click="(!generatedLinks ? submitForm() : Promise.resolve()).then(() => importToClient('clash', 'flclash'))"
                class="px-3 py-1.5 rounded-lg text-xs font-medium bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 transition-colors"
              >
                唤起 FlClash
              </button>
            </div>
          </div>

          <div class="p-3.5 rounded-xl bg-slate-50/80 dark:bg-slate-900/50 border border-slate-200/70 dark:border-slate-800 space-y-3">
            <div class="flex items-center justify-between gap-2">
              <span class="text-xs font-semibold text-slate-800 dark:text-slate-200">2. 直连本地 Mihomo 控制接口（API 热加载 / 实测节点死活）</span>
              <span
                class="px-2 py-0.5 rounded-full text-[11px] font-medium"
                x-bind:class="localClashConnected ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300' : 'bg-slate-200/70 dark:bg-slate-800 text-slate-500'"
                x-text="localClashConnected ? '已连接' : '未连接'"
              ></span>
            </div>

            <div class="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <input
                type="text"
                x-model="localClashApiUrl"
                placeholder="http://127.0.0.1:9090"
                class="sm:col-span-2 px-3 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100"
              />
              <input
                type="password"
                x-model="localClashSecret"
                placeholder={lang === 'en-US' ? 'Secret (optional)' : '访问密钥（可选）'}
                class="px-3 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100"
              />
            </div>

            <div class="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
              <div class="flex items-center gap-1.5">
                <span>常用端口:</span>
                <button type="button" x-on:click="localClashApiUrl = 'http://127.0.0.1:9090'" class="px-1.5 py-0.5 rounded bg-slate-200/70 dark:bg-slate-800 font-mono hover:text-primary-600">:9090</button>
                <button type="button" x-on:click="localClashApiUrl = 'http://127.0.0.1:9097'" class="px-1.5 py-0.5 rounded bg-slate-200/70 dark:bg-slate-800 font-mono hover:text-primary-600">:9097</button>
              </div>
              <span x-show="localClashStatusText" class="font-mono truncate max-w-[240px]" x-text="localClashStatusText"></span>
            </div>

            <div class="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                x-on:click="connectLocalClash()"
                x-bind:disabled="localClashConnecting"
                class="px-3 py-1.5 rounded-lg text-xs font-medium bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 transition-colors"
              >
                <span x-text="localClashConnecting ? '连接中…' : '测试连接'"></span>
              </button>
              <button
                type="button"
                x-on:click="pushConfigToLocalClash()"
                x-bind:disabled="localClashPushing || !input.trim()"
                class="px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white transition-colors disabled:opacity-50"
              >
                <span x-text="localClashPushing ? '正在推送热加载…' : '直推配置到本地内核热加载'"></span>
              </button>
              <button
                type="button"
                x-on:click="localClashModalOpen = false; probeNodesViaLocalClash()"
                x-bind:disabled="localClashProbing || !input.trim()"
                class="px-3 py-1.5 rounded-lg text-xs font-medium bg-primary-50 dark:bg-primary-950/60 text-primary-700 dark:text-primary-300 border border-primary-200/70 dark:border-primary-800/60 hover:bg-primary-100 transition-colors disabled:opacity-50"
              >
                实测节点死活并清理
              </button>
            </div>
            <p class="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
              需在本地 Clash 设置中开启「外部控制 / External Controller」（如 <code class="font-mono">127.0.0.1:9090</code>）。若配合本地 <code class="font-mono">smart.js</code> 覆写链使用，推荐用上方「方式 1」导入远程固定短链以保留客户端覆写链。
            </p>
          </div>
        </div>
      </div>

      <script dangerouslySetInnerHTML={{ __html: scriptContent }} />
    </div>
  );
};
