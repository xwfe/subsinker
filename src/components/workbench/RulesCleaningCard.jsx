/** @jsxRuntime automatic */
/** @jsxImportSource hono/jsx */
import { TextareaWithActions } from '../TextareaWithActions.jsx';

export const RulesCleaningCard = ({ t, isEn, children }) => (
  <>
        {/* Workspace 3 Header: Rules, Cleaning & Base Template */}
        <div
          x-show="activeWorkspace === 'rules'"
          class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-1"
        >
          <div class="space-y-1">
            <div class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold tracking-wide bg-indigo-50/90 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200/70 dark:border-indigo-800/60">
              <i class="fas fa-sliders text-[10px]"></i>
              <span>{isEn ? 'Shared Policy Engine' : '全局清洗 · 分流规则 · 底包定制'}</span>
            </div>
            <h2 class="text-lg sm:text-xl font-bold text-slate-900 dark:text-white tracking-tight">
              {isEn ? 'Rules, Cleaning & Base Templates' : '规则与底包工作台'}
            </h2>
            <p class="text-xs text-slate-500 dark:text-slate-400">
              {isEn ? 'All adjustments apply automatically to Subscription Hub and Offline Format Converter.' : '此处的清洗过滤、分流规则集、GitHub 镜像与底包设置将实时同步应用至「订阅聚合」与「格式互转」。'}
            </p>
          </div>
          <button
            type="button"
            x-on:click="switchWorkspace('hub')"
            class="self-start sm:self-center px-3.5 py-2 rounded-xl border border-slate-200/90 dark:border-slate-700/80 bg-white dark:bg-[#111726] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold transition-colors flex items-center gap-1.5 shrink-0"
          >
            <i class="fas fa-arrow-left text-[10px]"></i>
            <span>{isEn ? 'Back to Aggregator' : '返回订阅聚合'}</span>
          </button>
        </div>

        {/* Inline-Mode Notice inside Rules Workspace */}
        <div
          x-show="activeWorkspace === 'rules' && clashMode === 'inline'"
          class="px-4 py-3 rounded-2xl bg-amber-50/90 dark:bg-amber-950/45 border border-amber-200/80 dark:border-amber-800/70 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs text-amber-900 dark:text-amber-200"
        >
          <div class="flex items-center gap-2">
            <i class="fas fa-circle-info text-amber-500"></i>
            <span>当前处于「内置零规则透传」输出模式，仅下方「全局拉取与节点清洗」生效；如需启用多端分流规则集与底包模板，请切换至自定义多端模式。</span>
          </div>
          <button
            type="button"
            x-on:click="clashMode = 'custom'; showAdvanced = true"
            class="px-3 py-1.5 rounded-lg text-xs font-semibold bg-amber-600 hover:bg-amber-500 text-white transition-colors shrink-0"
          >
            切换至自定义多端分流
          </button>
        </div>

        {/* Zone 2: Global Fetch & Node Cleaning + Output-Mode-Specific Routing */}
        <section
          id="optional-settings-card"
          x-show="activeWorkspace === 'rules'"
          class="bg-white/95 dark:bg-[#111726]/95 rounded-2xl border border-slate-200/80 dark:border-slate-800/90 shadow-[0_1px_3px_rgba(15,23,42,0.03)] overflow-hidden"
        >
          {/* Card Header + Mode-Independent Global Fetch UA & Quick Node Cleaning Toggles */}
          <div class="p-4 sm:p-5 space-y-3">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div class="flex flex-wrap items-center gap-2">
                <span class="w-6 h-6 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center">
                  <i class="fas fa-sliders-h text-[11px]"></i>
                </span>
                <h2 class="text-sm font-semibold text-slate-800 dark:text-slate-100">
                  {isEn ? 'Global Fetch & Node Cleaning' : '全局拉取与节点清洗'}
                </h2>
                <span class="px-2 py-0.5 rounded-full text-[11px] font-medium bg-emerald-50/90 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200/60 dark:border-emerald-800/50">
                  {isEn ? 'Shared by Health Check & All Modes' : '体检与所有输出模式共用'}
                </span>
              </div>

              <div class="flex flex-wrap items-center gap-2">
                <button
                  id="global-fetch-ua-toggle-btn"
                  type="button"
                  x-on:click="showGlobalFetchEditor = !showGlobalFetchEditor"
                  class="px-2.5 py-1 rounded-lg text-xs font-medium transition-colors flex items-center gap-1.5 border"
                  x-bind:class="customUA && customUA.trim()
                    ? 'bg-primary-50 dark:bg-primary-950/50 text-primary-700 dark:text-primary-300 border-primary-200/80 dark:border-primary-800/70'
                    : 'bg-slate-50 dark:bg-slate-900/60 text-slate-600 dark:text-slate-300 border-slate-200/80 dark:border-slate-800 hover:bg-slate-100'"
                >
                  <i class="fas fa-globe text-[10px]"></i>
                  <span x-text="customUA && customUA.trim() ? ('全局默认拉取头: ' + customUA.trim()) : '全局默认拉取头: clash.meta'"></span>
                </button>

                <button
                  type="button"
                  x-on:click="showNamingEditor = !showNamingEditor"
                  class="px-2.5 py-1 rounded-lg text-xs font-medium transition-colors flex items-center gap-1.5 border"
                  x-bind:class="((nodeReplace && nodeReplace.trim()) || (nodeRename && nodeRename.trim()))
                    ? 'bg-violet-50 dark:bg-violet-950/50 text-violet-700 dark:text-violet-300 border-violet-200/80 dark:border-violet-800/70'
                    : 'bg-slate-50 dark:bg-slate-900/60 text-slate-600 dark:text-slate-300 border-slate-200/80 dark:border-slate-800 hover:bg-slate-100'"
                >
                  <i class="fas fa-signature text-[10px]"></i>
                  <span x-text="((nodeReplace && nodeReplace.trim()) || (nodeRename && nodeRename.trim())) ? '全局替换/重命名已启用' : '节点替换与变量重命名'"></span>
                </button>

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
            </div>

            <div class="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs">
              <label class="inline-flex items-center gap-2 cursor-pointer select-none text-slate-700 dark:text-slate-300" title="客户端每次刷新固定短链时，服务端实时剥离套餐到期、剩余流量、官网续费等假节点">
                <input type="checkbox" x-model="filterInfoNodes" class="w-3.5 h-3.5 rounded border-slate-300 dark:border-slate-600 text-primary-600 focus:ring-primary-500" />
                <span class="font-medium">动态过滤到期/流量提示占位节点</span>
              </label>

              <label class="inline-flex items-center gap-2 cursor-pointer select-none text-slate-700 dark:text-slate-300" title="对比完整握手参数（含 Reality sid/pbk、SSR 参数、住宅账号等）无损去重，防止占位节点吞真节点并保留跨地区 Anycast 标签">
                <input type="checkbox" x-model="dedupeNodes" class="w-3.5 h-3.5 rounded border-slate-300 dark:border-slate-600 text-primary-600 focus:ring-primary-500" />
                <span class="font-medium">无损合并同参数重复节点</span>
              </label>
            </div>

            {/* Mode-Independent Global Upstream Fetch UA Panel */}
            <div
              id="global-fetch-ua-panel"
              x-cloak
              x-show="showGlobalFetchEditor"
              class="p-3 rounded-xl bg-slate-50/80 dark:bg-slate-900/50 border border-slate-200/70 dark:border-slate-800 space-y-2"
            >
              <div class="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                <span>全局默认上游订阅拉取头（在「节点体检」「自定义」「纯净节点池」中统一生效，绝不透传浏览器 UA；若仅个别机场有特殊限制，请在上方「节点体检」点击该源单独设置 <code class="font-mono">@ua</code>，避免影响其他源）</span>
                <button
                  type="button"
                  x-show="customUA && customUA.trim()"
                  x-on:click="customUA = ''"
                  class="text-primary-600 dark:text-primary-400 hover:underline shrink-0"
                >
                  恢复默认 (clash.meta)
                </button>
              </div>

              <div class="flex flex-wrap items-center gap-1.5">
                {[
                  { label: 'clash.meta (默认)', val: '' },
                  { label: 'mihomo/1.19.3', val: 'mihomo/1.19.3' },
                  { label: 'ClashParty/1.7.0', val: 'ClashParty/1.7.0' },
                  { label: 'clash-verge/v2.2.3', val: 'clash-verge/v2.2.3' },
                  { label: '403 智能轮换 (auto-retry)', val: 'auto-retry' },
                  { label: 'v2rayN/7.9', val: 'v2rayN/7.9' }
                ].map((preset) => (
                  <button
                    type="button"
                    key={preset.label}
                    x-on:click={`customUA = '${preset.val}'`}
                    x-bind:class={`(customUA || '').trim() === '${preset.val}'
                      ? 'bg-primary-600 text-white border-primary-600'
                      : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-primary-400'`}
                    class="px-2 py-0.5 rounded-md text-[11px] font-mono border transition-colors"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>

              <input
                type="text"
                x-model="customUA"
                class="w-full px-3 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-primary-500/25 focus:border-primary-500"
                placeholder="留空默认使用 clash.meta；也可填 ClashParty/1.7.0 或 auto-retry"
              />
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
                cmMode="exclude"
                textareaClass="h-[104px] min-h-[90px]"
                textareaAttrs={{
                  'x-on:keydown': "handleEditorKeydown($event, 'excludeNodes', 'excludeNodesEditor')"
                }}
                placeholder={'# 支持单行与 /* ... */ 多行注释\n倍率|维护|测试\nexact:🇭🇰 香港失效节点 03'}
                preserveLabelSpace={false}
              />
            </div>

            {/* Global Regex Replace & Variable Rename Template Panel */}
            <div
              id="global-node-naming-panel"
              x-cloak
              x-show="showNamingEditor"
              class="p-3 rounded-xl bg-slate-50/80 dark:bg-slate-900/50 border border-slate-200/70 dark:border-slate-800 space-y-2.5"
            >
              <div class="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                <span>全局节点名称清洗与统一变量命名（去重后顺序执行，在体检、纯净节点池、四端订阅与离线互转中即时同步；<code class="font-mono">$DupIndex</code> 仅对同名组编号，唯一节点无多余尾号）</span>
                <button
                  type="button"
                  x-show="(nodeReplace && nodeReplace.trim()) || (nodeRename && nodeRename.trim())"
                  x-on:click="nodeReplace = ''; nodeRename = ''"
                  class="text-rose-600 dark:text-rose-400 hover:underline shrink-0"
                >
                  清空命名规则
                </button>
              </div>

              <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div class="space-y-1">
                  <label class="block text-[11px] font-medium text-slate-600 dark:text-slate-300">全局名称正则替换（<code class="font-mono">匹配=&gt;替换</code>，多条用 <code class="font-mono">;;</code> 分隔）</label>
                  <input
                    type="text"
                    x-model="nodeReplace"
                    class="w-full px-3 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-primary-500/25 focus:border-primary-500"
                    placeholder="如：\[.*?官网.*?\]=>;;专线=>IEPL"
                  />
                </div>
                <div class="space-y-1">
                  <div class="flex flex-wrap items-center justify-between gap-1">
                    <label class="block text-[11px] font-medium text-slate-600 dark:text-slate-300">全局重命名变量模板</label>
                    <div class="flex flex-wrap items-center gap-1">
                      {[
                        { label: '旗帜+地区+去重序号', tpl: '$Flag $Country$DupIndex' },
                        { label: '含协议标签', tpl: '$Flag $Country-$DupIndex:2 | $Protocol' }
                      ].map((preset) => (
                        <button
                          type="button"
                          key={preset.label}
                          x-on:click={`nodeRename = '${preset.tpl}'`}
                          class="px-1.5 py-0.5 rounded text-[10px] font-medium bg-violet-50 dark:bg-violet-950/60 text-violet-700 dark:text-violet-300 border border-violet-200/70 dark:border-violet-800/60 hover:border-violet-400"
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <input
                    type="text"
                    x-model="nodeRename"
                    class="w-full px-3 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-primary-500/25 focus:border-primary-500"
                    placeholder="如：$Flag $Country$DupIndex · $Protocol"
                  />
                </div>
              </div>

              <div class="flex flex-wrap items-center gap-1.5 pt-0.5">
                <span class="text-[11px] text-slate-400 dark:text-slate-500">点击插入变量:</span>
                {['$Flag', '$Country', '$CountryCode', '$Protocol', '$Name', '$OrigName', '$DupIndex', '$DupIndex:2', '$Index:2'].map((tok) => (
                  <button
                    type="button"
                    key={tok}
                    x-on:click={`appendRenameToken('global', '${tok}')`}
                    class="px-2 py-0.5 rounded-md text-[11px] font-mono bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:border-primary-400"
                  >
                    {tok}
                  </button>
                ))}
              </div>
            </div>

            {/* Mode-Independent Client Auto-Update Interval (`profile-update-interval` & Surge `interval`) */}
            <div class="pt-2 border-t border-slate-200/60 dark:border-slate-800/70 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <div class="text-xs font-medium text-slate-700 dark:text-slate-200">客户端订阅自动更新周期（Clash <code class="font-mono text-[11px]">profile-update-interval</code> / Surge <code class="font-mono text-[11px]">interval</code>）</div>
                <div class="text-[11px] text-slate-500 dark:text-slate-400">下发标准响应头与托管间隔，让 FlClash / Clash Party / Surge 按设定小时数自动静默刷新订阅。</div>
              </div>
              <div class="flex items-center gap-1.5 shrink-0">
                <select
                  x-model="updateIntervalHours"
                  aria-label="客户端自动更新周期"
                  class="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200"
                >
                  <option value="">跟随客户端默认</option>
                  <option value="6">每 6 小时</option>
                  <option value="12">每 12 小时</option>
                  <option value="24">每 24 小时（推荐）</option>
                  <option value="48">每 48 小时</option>
                  <option value="72">每 72 小时</option>
                  <option value="168">每 7 天 (168h)</option>
                </select>
                <input
                  type="number"
                  min="1"
                  max="8760"
                  x-model="updateIntervalHours"
                  placeholder="小时"
                  title="自定义更新间隔小时数 (1-8760)"
                  class="w-20 px-2 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 focus:outline-none focus:border-primary-500"
                />
              </div>
            </div>
          </div>

          {children}
        </section>
  </>
);
