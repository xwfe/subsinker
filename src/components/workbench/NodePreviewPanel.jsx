/** @jsxRuntime automatic */
/** @jsxImportSource hono/jsx */
import { GlobalNodesTablePanel } from './GlobalNodesTablePanel.jsx';
import { SourceDiagnosticsList } from './SourceDiagnosticsList.jsx';

export const NodePreviewPanel = ({ isEn }) => (
          <div
            id="node-preview-panel"
            x-cloak
            x-show="previewData"
            class="mt-4 pt-4 border-t border-slate-200/80 dark:border-slate-800/90 space-y-4"
          >
            <div class="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2.5">
              {/* Left: Title + Stacked Descriptive Hints Underneath */}
              <div class="flex items-start gap-2.5 min-w-0 flex-1">
                <span class="w-7 h-7 mt-0.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 border border-emerald-200/60 dark:border-emerald-800/60 flex items-center justify-center shrink-0">
                  <i class="fas fa-heart-pulse text-xs"></i>
                </span>
                <div class="min-w-0 space-y-1.5">
                  <h3 class="text-sm font-semibold text-slate-900 dark:text-white flex flex-wrap items-center gap-2 leading-7">
                    <span>订阅与节点健康诊断</span>
                    <span class="px-2 py-0.5 rounded-full text-xs font-mono tabular-nums bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200" x-text="(previewData?.nodeCount || 0) + ' 个有效节点'"></span>
                  </h3>
                  <div
                    x-show="Boolean(previewData?.isScopedPreview || previewData?.trafficSummary || getRemovableProblemSources().length > 0 || previewStale)"
                    class="flex flex-wrap items-center gap-1.5"
                  >
                    <span
                      x-show="previewData?.isScopedPreview"
                      class="px-2 py-0.5 rounded-full text-[11px] font-medium bg-emerald-50 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-800/60 inline-flex items-center gap-1"
                    >
                      <i class="fas fa-crosshairs text-[10px]"></i>
                      <span x-text="'单源体检: ' + (previewData?.scopedLabel || '当前行')"></span>
                    </span>
                    <span
                      x-show="previewData?.trafficSummary"
                      class="px-2.5 py-0.5 rounded-full text-[11px] font-mono tabular-nums border inline-flex items-center gap-1.5"
                      x-bind:class="getTrafficAlertLevel(previewData?.trafficSummary) === 'danger'
                        ? 'bg-red-50 dark:bg-red-950/60 text-red-700 dark:text-red-300 border-red-200/80 dark:border-red-800/60'
                        : (getTrafficAlertLevel(previewData?.trafficSummary) === 'warn'
                          ? 'bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border-amber-200/80 dark:border-amber-800/60'
                          : 'bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300 border-sky-200/70 dark:border-sky-800/60')"
                      title="多机场汇总已用流量 / 总配额与最早到期预警"
                    >
                      <i class="fas fa-chart-pie text-[10px]"></i>
                      <span x-text="'汇总流量: ' + formatTrafficSummaryText(previewData?.trafficSummary) + (formatExpireBadgeText(previewData?.trafficSummary) ? (' · 最早 ' + formatExpireBadgeText(previewData?.trafficSummary)) : '')"></span>
                    </span>
                    <span
                      x-show="getRemovableProblemSources().length > 0"
                      class="px-2 py-0.5 rounded-full text-[11px] font-medium bg-red-50 dark:bg-red-950/60 text-red-600 dark:text-red-400 border border-red-200/70 dark:border-red-800/60"
                      x-text="getRemovableProblemSources().length + ' 个异常源可清理'"
                    ></span>
                    <span
                      x-show="previewStale"
                      class="px-2 py-0.5 rounded-full text-[11px] font-medium bg-amber-50 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300 border border-amber-200/80 dark:border-amber-800/60 inline-flex items-center gap-1"
                    >
                      <i class="fas fa-clock-rotate-left text-[10px]"></i>
                      <span>输入已变更，体检结果待刷新</span>
                    </span>
                  </div>
                </div>
              </div>

              {/* Right: All Action Buttons Aligned in a Single Right-Anchored Row */}
              <div id="preview-header-actions" class="flex items-center justify-end gap-1.5 shrink-0 whitespace-nowrap self-end sm:self-start overflow-x-auto thin-scroll">
                <button
                  type="button"
                  x-show="previewData?.isScopedPreview"
                  x-on:click="runNodeHealthCheck()"
                  x-bind:disabled="isInputLocked()"
                  class="h-7 px-2.5 rounded-lg text-xs font-semibold bg-white dark:bg-slate-800 text-primary-600 dark:text-primary-400 border border-primary-200/80 dark:border-primary-800/60 hover:bg-primary-50 dark:hover:bg-primary-950/50 transition-colors inline-flex items-center gap-1.5 disabled:opacity-50"
                  title="扩展体检范围至输入区中的全部订阅与节点"
                >
                  <i class="fas fa-layer-group text-[10px]"></i>
                  <span>体检全部输入源</span>
                </button>
                <button
                  type="button"
                  x-show="previewStale"
                  x-on:click="runNodeHealthCheck()"
                  x-bind:disabled="isInputLocked()"
                  class="h-7 px-2.5 rounded-lg text-xs font-semibold bg-amber-100 dark:bg-amber-950/80 text-amber-800 dark:text-amber-300 border border-amber-300/80 dark:border-amber-700/70 hover:bg-amber-200/80 transition-colors inline-flex items-center gap-1.5 disabled:opacity-50"
                  title="输入或过滤项已修改，点击重新体检刷新结果"
                >
                  <i class="fas fa-arrows-rotate text-[10px]" x-bind:class="isInputLocked() ? 'fa-spin' : ''"></i>
                  <span>重新体检</span>
                </button>
                <button
                  type="button"
                  x-show="getRemovableProblemSources().length > 0"
                  x-on:click="removeProblemSources(true)"
                  class="h-7 px-2.5 rounded-lg text-xs font-semibold bg-red-600 hover:bg-red-500 text-white transition-colors inline-flex items-center gap-1.5"
                >
                  <i class="fas fa-broom text-[11px]"></i>
                  <span x-text="'一键剔除异常源 (' + getRemovableProblemSources().length + ')'"></span>
                </button>
                <button
                  type="button"
                  x-show="getDeadRemovableNodes().length > 0"
                  x-on:click="removeDeadProbedNodes()"
                  class="h-7 px-2.5 rounded-lg text-xs font-semibold bg-rose-600 hover:bg-rose-500 text-white transition-colors inline-flex items-center gap-1.5"
                >
                  <i class="fas fa-trash-can text-[11px]"></i>
                  <span x-text="'剔除实测死节点 (' + getDeadRemovableNodes().length + ')'"></span>
                </button>

                {/* Unified "本机 Clash 测活" Button */}
                <button
                  type="button"
                  x-show="previewData?.nodes?.length > 0"
                  x-on:click="togglePreviewClashConfigPanel()"
                  x-bind:class="(previewClashConfigOpen && !previewPanelCollapsed)
                    ? 'bg-primary-600 text-white border-primary-600'
                    : 'bg-primary-50 dark:bg-primary-950/60 text-primary-700 dark:text-primary-300 border-primary-200/70 dark:border-primary-800/60 hover:bg-primary-100'"
                  class="h-7 px-3 rounded-lg text-xs font-semibold border transition-colors inline-flex items-center gap-1.5"
                  title="展开本机 Clash / Mihomo 内核连接、直推热加载与节点真实延迟测活"
                >
                  <span
                    class="w-1.5 h-1.5 rounded-full"
                    x-bind:class="localClashConnected ? ((previewClashConfigOpen && !previewPanelCollapsed) ? 'bg-white' : 'bg-emerald-500') : ((previewClashConfigOpen && !previewPanelCollapsed) ? 'bg-primary-200' : 'bg-slate-400')"
                  ></span>
                  <i class="fas text-[10px]" x-bind:class="localClashProbing ? 'fa-spinner fa-spin' : 'fa-heart-pulse'"></i>
                  <span x-text="localClashProbing ? '本机测活中…' : '本机 Clash 测活'"></span>
                </button>

                {/* Non-Destructive Collapse / Expand Toggle — Preserves previewData & Caches */}
                <button
                  id="collapse-preview-btn"
                  type="button"
                  x-on:click="togglePreviewPanelCollapse()"
                  x-bind:aria-expanded="String(!previewPanelCollapsed)"
                  class="h-7 px-2.5 rounded-lg text-xs font-medium border transition-colors inline-flex items-center gap-1.5"
                  x-bind:class="previewPanelCollapsed
                    ? 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200/80 dark:border-slate-700 hover:bg-slate-200/80 dark:hover:bg-slate-700'
                    : 'bg-white/70 dark:bg-slate-900/60 text-slate-500 dark:text-slate-300 border-slate-200/70 dark:border-slate-800 hover:text-slate-800 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800'"
                  x-bind:title="previewPanelCollapsed ? '展开节点体检详情面板' : '收起节点体检详情面板（保留体检缓存）'"
                >
                  <span x-text="previewPanelCollapsed ? '展开体检' : '收起体检'"></span>
                  <i
                    class="fas fa-chevron-down text-[10px] transition-transform duration-150"
                    x-bind:class="previewPanelCollapsed ? '' : 'rotate-180'"
                  ></i>
                </button>
              </div>
            </div>

            <div id="node-preview-panel-body" x-show="!previewPanelCollapsed" class="space-y-4">
              {/* Merged Local Clash Kernel & Live Node Probing Panel inside "本机 Clash 测活" */}
              <div
                id="local-clash-probe-panel"
                x-show="previewClashConfigOpen"
                class="p-3.5 rounded-xl bg-slate-50/90 dark:bg-slate-900/60 border border-primary-200/70 dark:border-primary-800/60 space-y-2.5"
              >
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <div class="flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-200">
                    <i class="fas fa-plug text-emerald-500 text-[11px]"></i>
                    <span>本机 Clash / Mihomo 内核连接与实测死活</span>
                  </div>
                  <div class="flex items-center gap-2">
                    <span
                      x-show="localClashStatusText"
                      class="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate max-w-[280px]"
                      x-text="localClashStatusText"
                    ></span>
                    <span
                      class="px-2 py-0.5 rounded-full text-[10px] font-semibold"
                      x-bind:class="localClashConnected ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200/70 dark:border-emerald-800/60' : 'bg-slate-200/70 dark:bg-slate-800 text-slate-500'"
                      x-text="localClashConnected ? '内核已连接' : '未连接'"
                    ></span>
                  </div>
                </div>

                <div class="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                  <div class="sm:col-span-5 flex items-center gap-1.5">
                    <input
                      type="text"
                      x-model="localClashApiUrl"
                      placeholder="http://127.0.0.1:9090"
                      class="w-full px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 focus:outline-none focus:border-primary-500"
                    />
                    <button type="button" x-on:click="localClashApiUrl = 'http://127.0.0.1:9090'" class="px-2 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono text-[11px] hover:text-primary-600 shrink-0">:9090</button>
                    <button type="button" x-on:click="localClashApiUrl = 'http://127.0.0.1:9097'" class="px-2 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono text-[11px] hover:text-primary-600 shrink-0">:9097</button>
                  </div>

                  <div class="sm:col-span-7 flex flex-wrap sm:flex-nowrap items-center gap-1.5">
                    <input
                      type="password"
                      x-model="localClashSecret"
                      placeholder={isEn ? 'Secret (optional)' : '密钥 Secret（可选）'}
                      class="flex-1 min-w-[110px] px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 focus:outline-none focus:border-primary-500"
                    />
                    <button
                      type="button"
                      x-on:click="connectLocalClash()"
                      x-bind:disabled="localClashConnecting"
                      class="px-2.5 py-1.5 rounded-lg text-xs font-medium bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 whitespace-nowrap"
                    >
                      <span x-text="localClashConnecting ? '连接中…' : '测试连接'"></span>
                    </button>
                    <button
                      type="button"
                      x-on:click="pushConfigToLocalClash()"
                      x-bind:disabled="localClashPushing || !input.trim()"
                      class="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white disabled:opacity-50 whitespace-nowrap"
                    >
                      <span x-text="localClashPushing ? '推送中…' : '直推本地内核热加载'"></span>
                    </button>
                    <button
                      type="button"
                      x-on:click="probeNodesViaLocalClash()"
                      x-bind:disabled="localClashProbing || !input.trim()"
                      class="px-3 py-1.5 rounded-lg text-xs font-semibold bg-primary-600 hover:bg-primary-500 text-white disabled:opacity-50 whitespace-nowrap flex items-center gap-1"
                    >
                      <i class="fas text-[10px]" x-bind:class="localClashProbing ? 'fa-spinner fa-spin' : 'fa-play'"></i>
                      <span x-text="localClashProbing ? '测活中…' : '开始测活'"></span>
                    </button>
                  </div>
                </div>

                <p class="text-[11px] text-slate-500 dark:text-slate-400">
                  提示：若本地内核尚未加载当前节点池，可先点击「直推本地内核热加载」（或在订阅链接中导入 Clash），再点击「开始测活」逐节点并发探测真实握手延迟。
                </p>
              </div>

              {/* Compatibility & Source Warnings */}
              <div x-show="getDisplayPreviewWarnings().length > 0" class="p-3 rounded-xl bg-amber-50/80 dark:bg-amber-950/35 border border-amber-200/70 dark:border-amber-800/50 space-y-1">
                <template x-for="(warn, wIdx) in getDisplayPreviewWarnings()" x-bind:key="wIdx">
                  <p class="text-xs text-amber-800 dark:text-amber-300 flex items-start gap-2">
                    <i class="fas fa-triangle-exclamation text-[11px] mt-0.5 text-amber-500"></i>
                    <span x-text="warn"></span>
                  </p>
                </template>
              </div>

              {/* Reversible Blocked Nodes & Active Exclude Rules Bar */}
              <div
                id="excluded-nodes-undo-bar"
                x-show="getActiveExcludeRules().length > 0"
                class="px-3 py-2 rounded-xl bg-rose-50/75 dark:bg-rose-950/30 border border-rose-200/75 dark:border-rose-800/60 flex flex-wrap items-center justify-between gap-2"
              >
                <div class="flex flex-wrap items-center gap-1.5 min-w-0 flex-1">
                  <span class="text-xs font-medium text-rose-700 dark:text-rose-300 inline-flex items-center gap-1.5 shrink-0">
                    <i class="fas fa-ban text-[11px]"></i>
                    <span x-text="'已屏蔽 (' + getActiveExcludeRules().length + ((previewData?.excludedCount || 0) > 0 ? (' 条规则 · 命中 ' + previewData.excludedCount + ' 节点') : ' 条规则') + '):'"></span>
                  </span>
                  <template x-for="rule in getActiveExcludeRules()" x-bind:key="rule.rawRule">
                    <button
                      type="button"
                      x-on:click="unexcludeRule(rule.rawRule)"
                      class="px-2 py-0.5 rounded-lg text-xs font-mono bg-white dark:bg-slate-900 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800/70 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 hover:text-emerald-700 dark:hover:text-emerald-300 hover:border-emerald-300 transition-colors inline-flex items-center gap-1.5 max-w-[240px]"
                      title="点击撤销此条屏蔽规则并立即恢复节点"
                    >
                      <span class="truncate" x-text="rule.label"></span>
                      <i class="fas fa-rotate-left text-[10px] opacity-75 shrink-0"></i>
                    </button>
                  </template>
                </div>
                <div class="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    x-on:click="clearAllExcludedNodes()"
                    class="h-6 px-2 rounded-md text-[11px] font-semibold bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border border-rose-200/80 dark:border-rose-800/60 hover:text-emerald-600 dark:hover:text-emerald-400 hover:border-emerald-300 transition-colors inline-flex items-center gap-1"
                  >
                    <i class="fas fa-rotate-left text-[10px]"></i>
                    <span>全部恢复</span>
                  </button>
                  <button
                    type="button"
                    x-on:click="openExcludeRulesWorkspace()"
                    class="h-6 px-2 rounded-md text-[11px] font-medium text-rose-700 dark:text-rose-300 hover:underline inline-flex items-center"
                  >
                    编辑规则
                  </button>
                </div>
              </div>

              <GlobalNodesTablePanel />
              <SourceDiagnosticsList />
            </div>
          </div>
);
