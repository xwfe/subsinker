/** @jsxRuntime automatic */
/** @jsxImportSource hono/jsx */
import { TextareaWithActions } from '../TextareaWithActions.jsx';

export const OfflineConverterWorkspace = ({ isEn, initialWorkspace }) => (
      <section
        id="converter-workspace"
        x-cloak={initialWorkspace !== 'converter' ? true : undefined}
        x-show="activeWorkspace === 'converter'"
        class="space-y-4"
      >
        {/* Converter Header + Cross-Workspace RAM Bridge */}
        <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-1">
          <div class="space-y-1 min-w-0">
            <div class="flex flex-wrap items-center gap-2">
              <span class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold tracking-wide bg-emerald-50/90 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200/70 dark:border-emerald-800/60">
                <span class="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
                <span>100% 纯浏览器本地实时运算 · 0 Worker 请求 · 0 节点数据上传</span>
              </span>
              <span class="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-mono bg-slate-100 dark:bg-slate-800/90 text-slate-600 dark:text-slate-300">
                12 协议 × 9 目标格式双向互转
              </span>
            </div>
            <h2 class="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
              {isEn ? 'Offline Bidirectional Format Converter' : '多协议双向格式互转工作台'}
            </h2>
            <p class="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
              {isEn
                ? 'Instant bidirectional conversion between proxy share URIs, Base64, Clash Meta/Legacy, Sing-Box, Surge, Loon, Quantumult X and Surfboard.'
                : '支持节点分享链接、Base64 与 Clash Meta / Legacy、Sing-Box、Surge、Loon、Quantumult X、Surfboard 完整配置双向实时互转，并自动按目标内核过滤不兼容协议。'}
            </p>
          </div>

          <div class="flex flex-wrap items-center gap-2 shrink-0 w-full sm:w-auto">
            <button
              id="converter-import-hub-btn"
              type="button"
              x-on:click="importFromAggregatorToConverter()"
              class="flex-1 sm:flex-none justify-center px-3 sm:px-3.5 py-2 rounded-xl border border-slate-200/90 dark:border-slate-700/80 bg-white dark:bg-[#111726] text-slate-700 dark:text-slate-200 hover:border-primary-400 dark:hover:border-primary-600 hover:text-primary-600 dark:hover:text-primary-400 text-xs font-semibold transition-colors flex items-center gap-1.5 sm:gap-2 shadow-2xs"
              title="零网络请求导入「订阅聚合」中的体检节点内存池或当前编辑器内容"
            >
              <i class="fas fa-download text-xs text-primary-500"></i>
              <span>从体检池 / 聚合框导入</span>
              <span
                x-show="previewData && previewData.nodeCount > 0"
                class="px-1.5 py-0.5 rounded-full text-[10px] font-mono bg-emerald-50 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300 border border-emerald-200/60 dark:border-emerald-800/50"
                x-text="(previewData?.nodeCount || 0) + ' 缓存节点'"
              ></span>
            </button>

            <button
              id="converter-send-hub-btn"
              type="button"
              x-on:click="sendConverterToAggregator()"
              x-bind:disabled="!converterInput || !converterInput.trim()"
              class="flex-1 sm:flex-none justify-center px-3 sm:px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-primary-600 dark:hover:bg-primary-500 text-white text-xs font-semibold transition-colors flex items-center gap-1.5 shadow-2xs disabled:opacity-45 disabled:pointer-events-none"
              title="将当前转换的节点提取为纯净链接并送回「订阅聚合」生成多端固定短链"
            >
              <i class="fas fa-paper-plane text-[11px]"></i>
              <span>送回聚合生成短链</span>
            </button>
          </div>
        </div>

        {/* Target Format Selector + Scope Toggle + One-Click Bidirectional Swap Bar */}
        <div class="bg-white/95 dark:bg-[#111726]/95 rounded-2xl border border-slate-200/80 dark:border-slate-800/90 p-3 sm:p-4 shadow-[0_1px_3px_rgba(15,23,42,0.03)] space-y-3">
          <div class="flex flex-col xl:flex-row xl:items-center justify-between gap-2.5 sm:gap-3">
            {/* 9 Target Format Pills (Single-row swipeable ribbon on mobile, wrapped on sm+) */}
            <div class="flex flex-nowrap sm:flex-wrap items-center gap-1.5 overflow-x-auto sm:overflow-visible no-scrollbar pb-0.5 sm:pb-0 -mx-1 px-1 sm:mx-0 sm:px-0">
              <span class="text-xs font-semibold text-slate-500 dark:text-slate-400 mr-1 shrink-0">目标格式：</span>
              <template x-for="fmt in getConverterTargetList()" x-bind:key="fmt.id">
                <button
                  type="button"
                  x-on:click="setConverterTarget(fmt.id)"
                  class="shrink-0 px-2.5 py-1.5 rounded-xl text-xs font-medium border transition-all flex items-center gap-1.5"
                  x-bind:class="converterTarget === fmt.id
                    ? 'bg-slate-900 text-white border-slate-900 dark:bg-primary-600 dark:border-primary-500 shadow-2xs font-semibold'
                    : 'bg-slate-50/80 dark:bg-slate-900/60 text-slate-700 dark:text-slate-300 border-slate-200/80 dark:border-slate-800 hover:border-primary-300 dark:hover:border-primary-700'"
                >
                  <span x-text="fmt.label"></span>
                  <span
                    class="px-1.5 py-0.2 rounded text-[10px] font-mono"
                    x-bind:class="converterTarget === fmt.id
                      ? 'bg-white/15 text-white'
                      : 'bg-slate-200/70 dark:bg-slate-800 text-slate-500 dark:text-slate-400'"
                    x-text="fmt.badge"
                  ></span>
                </button>
              </template>
            </div>

            {/* Right Controls: Output Scope + Bidirectional Swap */}
            <div class="flex flex-wrap items-center gap-2 shrink-0">
              <div
                x-show="converterTarget !== 'uri' && converterTarget !== 'base64'"
                class="inline-flex items-center p-0.5 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800"
              >
                <button
                  type="button"
                  x-on:click="setConverterScope('full')"
                  class="px-2.5 py-1 rounded-lg text-xs font-medium transition-colors"
                  x-bind:class="converterScope === 'full'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-2xs font-semibold'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'"
                >
                  完整可运行配置
                </button>
                <button
                  type="button"
                  x-on:click="setConverterScope('nodes')"
                  class="px-2.5 py-1 rounded-lg text-xs font-medium transition-colors"
                  x-bind:class="converterScope === 'nodes'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-2xs font-semibold'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'"
                >
                  仅节点段
                </button>
              </div>

              <button
                id="converter-swap-btn"
                type="button"
                x-on:click="swapConverterDirection()"
                class="px-3 py-1.5 rounded-xl text-xs font-semibold bg-primary-50 dark:bg-primary-950/60 text-primary-700 dark:text-primary-300 border border-primary-200/80 dark:border-primary-800/70 hover:bg-primary-100 dark:hover:bg-primary-900/60 transition-colors flex items-center gap-1.5"
                title="将右侧输出移入左侧输入框，并在「配置文件 ↔ 节点分享链接」之间一键反向互转"
              >
                <i class="fas fa-arrows-rotate text-[11px]"></i>
                <span>⇄ 互换方向</span>
              </button>
            </div>
          </div>
        </div>

        {/* Kernel Protocol Compatibility Filter Banner (Auto-Skipped Incompatible Nodes) */}
        <div
          x-show="converterStats.skippedNodes && converterStats.skippedNodes.length > 0"
          class="rounded-2xl border border-amber-300/85 dark:border-amber-700/75 bg-amber-50/90 dark:bg-amber-950/50 px-4 py-3 space-y-2 text-xs"
        >
          <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div class="flex items-center gap-2 text-amber-900 dark:text-amber-200 font-medium">
              <i class="fas fa-shield-halved text-amber-500"></i>
              <span
                x-text="'内核协议兼容保护：当前目标 ' + getConverterTargetMeta().label + ' 不支持其中 ' + converterStats.skippedNodes.length + ' 个节点的协议，已自动过滤以避免客户端导入报错。'"
              ></span>
            </div>
            <button
              type="button"
              x-on:click="converterSkippedExpanded = !converterSkippedExpanded"
              class="self-start sm:self-auto px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-white/80 dark:bg-slate-900/70 text-amber-800 dark:text-amber-200 border border-amber-300/70 dark:border-amber-700/70 hover:bg-white transition-colors shrink-0"
              x-text="converterSkippedExpanded ? '收起跳过明细' : '查看已跳过节点 (' + converterStats.skippedNodes.length + ')'"
            ></button>
          </div>
          <div x-show="converterSkippedExpanded" class="pt-1 flex flex-wrap gap-1.5">
            <template x-for="(sk, skIdx) in converterStats.skippedNodes" x-bind:key="skIdx + '-' + sk.name">
              <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white/90 dark:bg-slate-900/80 border border-amber-200/80 dark:border-amber-800/70 text-[11px] text-slate-700 dark:text-slate-200 font-mono">
                <span class="text-amber-700 dark:text-amber-300 font-semibold" x-text="sk.protocol"></span>
                <span class="text-slate-400">·</span>
                <span class="truncate max-w-[180px]" x-text="sk.name"></span>
              </span>
            </template>
          </div>
        </div>

        {/* Remote URL Offline Privacy Hint Banner */}
        <div
          x-show="converterStats.remoteUrlCount > 0"
          class="rounded-2xl border border-sky-200/80 dark:border-sky-800/70 bg-sky-50/90 dark:bg-sky-950/45 px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-sky-900 dark:text-sky-200"
        >
          <div class="flex items-center gap-2">
            <i class="fas fa-lock text-sky-500"></i>
            <span x-text="'检测到 ' + converterStats.remoteUrlCount + ' 条远程机场订阅链接：纯离线互转模式绝不发起网络请求；如需转换远程订阅，请先在「订阅聚合」执行一次节点体检，即可一键零请求导入内存节点。'"></span>
          </div>
          <button
            type="button"
            x-on:click="switchWorkspace('hub')"
            class="self-start sm:self-auto px-3 py-1 rounded-lg text-xs font-semibold bg-sky-600 hover:bg-sky-500 text-white transition-colors shrink-0"
          >
            前往订阅聚合体检
          </button>
        </div>

        {/* Side-by-Side Dual CodeMirror 6 Panes */}
        <div class="grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch">
          {/* Left Input Pane */}
          <div class="bg-white/95 dark:bg-[#111726]/95 rounded-2xl border border-slate-200/80 dark:border-slate-800/90 p-4 shadow-[0_1px_3px_rgba(15,23,42,0.03)] flex flex-col gap-3 min-w-0">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div class="flex flex-wrap items-center gap-2 min-w-0">
                <span class="text-xs sm:text-sm font-semibold text-slate-800 dark:text-slate-100">输入源（链接或配置）</span>
                <span
                  class="px-2 py-0.5 rounded-md text-[11px] font-mono bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200/70 dark:border-slate-700"
                  x-text="converterStats.detectedFormat"
                ></span>
                <span
                  x-show="converterStats.totalParsed > 0"
                  class="px-2 py-0.5 rounded-md text-[11px] font-mono bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200/60 dark:border-emerald-800/60"
                  x-text="'识别 ' + converterStats.totalParsed + ' 节点'"
                ></span>
              </div>

              <div class="flex items-center gap-1.5 shrink-0">
                <button
                  id="converter-demo-btn"
                  type="button"
                  x-on:click="fillConverterDemo()"
                  class="px-2.5 py-1 rounded-lg text-xs font-medium bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200/80 dark:hover:bg-slate-700 transition-colors"
                >
                  填入示例
                </button>
                <button
                  type="button"
                  x-show="converterInput && converterInput.trim()"
                  x-on:click="clearConverter()"
                  class="px-2.5 py-1 rounded-lg text-xs font-medium text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/50 border border-rose-200/70 dark:border-rose-800/60 hover:bg-rose-100 transition-colors"
                >
                  清空
                </button>
              </div>
            </div>

            <TextareaWithActions
              id="converterInputEditor"
              name="converterInputEditor"
              rows={20}
              model="converterInput"
              variant="mono"
              cmMode="mixed"
              preserveLabelSpace={false}
              textareaClass="max-sm:h-[260px] h-[440px] sm:h-[480px] !resize-none"
              placeholder="在此粘贴任意节点分享链接（VLESS / VMess / Hy2 / Trojan / SS / SSR / TUIC / WG / AnyTLS）、Base64 文本，或完整的 Clash YAML / Sing-Box JSON / Surge / Loon / Quantumult X 配置文件…"
            />
          </div>

          {/* Right Output Pane */}
          <div class="bg-white/95 dark:bg-[#111726]/95 rounded-2xl border border-slate-200/80 dark:border-slate-800/90 p-4 shadow-[0_1px_3px_rgba(15,23,42,0.03)] flex flex-col gap-3 min-w-0">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div class="flex flex-wrap items-center gap-2 min-w-0">
                <span class="text-xs sm:text-sm font-semibold text-slate-800 dark:text-slate-100">转换结果（只读预览）</span>
                <span
                  class="px-2 py-0.5 rounded-md text-[11px] font-mono bg-primary-50 dark:bg-primary-950/60 text-primary-700 dark:text-primary-300 border border-primary-200/70 dark:border-primary-800/60"
                  x-text="getConverterTargetMeta().label + ' · .' + getConverterTargetMeta().ext"
                ></span>
                <span
                  x-show="converterStats.exportedCount > 0"
                  class="px-2 py-0.5 rounded-md text-[11px] font-mono bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200/60 dark:border-emerald-800/60"
                  x-text="'输出 ' + converterStats.exportedCount + ' 节点'"
                ></span>
              </div>

              <div class="flex items-center gap-1.5 shrink-0">
                <button
                  id="converter-copy-btn"
                  type="button"
                  x-on:click="copyConverterOutput()"
                  x-bind:disabled="!converterOutput || !converterOutput.trim()"
                  class="px-2.5 py-1 rounded-lg text-xs font-semibold bg-primary-600 hover:bg-primary-500 text-white transition-colors flex items-center gap-1 disabled:opacity-45 disabled:pointer-events-none"
                >
                  <i class="fas fa-copy text-[10px]"></i>
                  <span>复制</span>
                </button>
                <button
                  id="converter-download-btn"
                  type="button"
                  x-on:click="downloadConverterOutput()"
                  x-bind:disabled="!converterOutput || !converterOutput.trim()"
                  class="px-2.5 py-1 rounded-lg text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200/80 dark:border-slate-700 hover:bg-slate-200/80 dark:hover:bg-slate-700 transition-colors flex items-center gap-1 disabled:opacity-45 disabled:pointer-events-none"
                >
                  <i class="fas fa-file-arrow-down text-[10px]"></i>
                  <span x-text="'下载 .' + getConverterTargetMeta().ext"></span>
                </button>
              </div>
            </div>

            <TextareaWithActions
              id="converterOutputEditor"
              name="converterOutputEditor"
              rows={20}
              model="converterOutput"
              variant="mono"
              cmMode="config"
              cmConfigType="clash"
              cmReadonly={true}
              preserveLabelSpace={false}
              textareaClass="max-sm:h-[260px] h-[440px] sm:h-[480px] !resize-none"
              placeholder="左侧输入任意节点或配置文件后，此处将即时离线生成目标配置或分享链接（零网络请求）…"
            />
          </div>
        </div>
      </section>
);
