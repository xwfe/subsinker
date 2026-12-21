/** @jsxRuntime automatic */
/** @jsxImportSource hono/jsx */
import { NodeSourceViewer, NodeIpProbeViewer } from './NodeInspectViewers.jsx';
import { SourcePolicyForm } from './SourcePolicyForm.jsx';

export const SourceDiagnosticsList = () => (
            <div id="source-diagnostics-section" x-show="(previewData?.sources?.length || 0) > 0" class="space-y-2 pt-2 border-t border-slate-200/70 dark:border-slate-800/80">
              <div class="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                <span>输入源健康诊断（点击任意输入源行即可查看节点情况、单独设置该源 UA/前缀/过滤策略与原始源码）</span>
                <div class="flex items-center gap-3">
                  <span class="font-mono text-[10px] px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400" x-text="'默认拉取头: ' + ((customUA && customUA.trim()) || 'clash.meta')"></span>
                  <button
                    type="button"
                    x-show="inspectedSourceIndex > 0"
                    x-on:click="inspectedSourceIndex = 0"
                    class="text-primary-600 dark:text-primary-400 hover:underline font-medium"
                  >
                    收起已展开源
                  </button>
                </div>
              </div>

              <div class="space-y-2">
                <template x-for="src in (previewData?.sources || [])" x-bind:key="src.index">
                  <div
                    x-bind:id="'source-card-' + src.index"
                    class="rounded-xl border transition-colors overflow-hidden"
                    x-bind:class="{
                      'border-red-200/90 dark:border-red-900/70 bg-red-50/40 dark:bg-red-950/20': src.status === 'failed',
                      'border-amber-200/90 dark:border-amber-800/70 bg-amber-50/40 dark:bg-amber-950/20': src.status === 'info_only',
                      'border-cyan-200/90 dark:border-cyan-800/70 bg-cyan-50/40 dark:bg-cyan-950/20': src.status === 'passthrough',
                      'border-primary-300 dark:border-primary-700 bg-primary-50/30 dark:bg-primary-950/20': src.status === 'ok' && inspectedSourceIndex === src.index,
                      'border-slate-200/80 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-900/40': src.status === 'ok' && inspectedSourceIndex !== src.index
                    }"
                  >
                    {/* Clickable Source Summary Row */}
                    <div
                      role="button"
                      tabindex="0"
                      x-on:click="toggleInspectSource(src)"
                      {...{ 'x-on:keydown.enter.prevent': 'toggleInspectSource(src)' }}
                      class="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 text-xs cursor-pointer hover:bg-slate-100/60 dark:hover:bg-slate-800/40 transition-colors select-none"
                    >
                      <div class="flex flex-wrap items-center gap-1.5 text-left min-w-0 flex-1">
                        <i
                          class="fas fa-chevron-right text-[10px] text-slate-400 transition-transform duration-150"
                          x-bind:class="inspectedSourceIndex === src.index ? 'rotate-90 text-primary-500' : ''"
                        ></i>
                        <span class="font-mono text-[11px] px-1.5 py-0.5 rounded bg-slate-200/80 dark:bg-slate-800 text-slate-700 dark:text-slate-300 tabular-nums" x-text="'#' + src.index"></span>
                        <span class="text-[11px] font-medium text-slate-500 dark:text-slate-400" x-text="src.kindLabel"></span>
                        <span
                          x-show="src.directives && src.directives.name"
                          class="px-1.5 py-0.5 rounded text-[11px] font-semibold bg-primary-50 dark:bg-primary-950/60 text-primary-700 dark:text-primary-300 border border-primary-200/60 dark:border-primary-800/50"
                          x-text="src.directives && src.directives.name"
                        ></span>
                        <span class="font-mono text-slate-800 dark:text-slate-200 truncate max-w-[200px] sm:max-w-xs" x-text="getSourceSnippet(src)"></span>
                        <span
                          {...{ 'x-on:click.stop': 'jumpToSourceLine(src)' }}
                          class="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800/90 text-slate-500 dark:text-slate-400 hover:text-primary-600 dark:hover:text-primary-400 hover:bg-primary-50 dark:hover:bg-primary-950/60 transition-colors"
                          title="点击在编辑器中定位并高亮该输入源行"
                          x-text="src.startLine === src.endLine ? ('L' + src.startLine) : ('L' + src.startLine + '-L' + src.endLine)"
                        ></span>
                        <span
                          x-show="src.directives && src.directives.ua"
                          class="px-1.5 py-0.5 rounded text-[10px] font-mono bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200/60 dark:border-indigo-800/50"
                          x-text="src.directives && ('UA: ' + src.directives.ua)"
                        ></span>
                        <span
                          x-show="src.directives && (src.directives.prefix || src.directives.suffix || src.directives.replace || src.directives.rename)"
                          class="px-1.5 py-0.5 rounded text-[10px] bg-violet-50 dark:bg-violet-950/60 text-violet-700 dark:text-violet-300 border border-violet-200/60 dark:border-violet-800/50"
                        >命名修饰</span>
                        <span
                          x-show="src.directives && (src.directives.include || src.directives.exclude)"
                          class="px-1.5 py-0.5 rounded text-[10px] bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300 border border-teal-200/60 dark:border-teal-800/50"
                        >单源过滤</span>
                        <span
                          x-show="src.directives && src.directives.dialer"
                          class="px-1.5 py-0.5 rounded text-[10px] font-mono bg-fuchsia-50 dark:bg-fuchsia-950/60 text-fuchsia-700 dark:text-fuchsia-300 border border-fuchsia-200/60 dark:border-fuchsia-800/50"
                          x-text="src.directives && ('⛓ 前置: ' + src.directives.dialer)"
                        ></span>
                        <span
                          x-show="src.directives && src.directives.redirect === 'follow'"
                          class="px-1.5 py-0.5 rounded text-[10px] bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200/60 dark:border-amber-800/50"
                        >允许3xx</span>
                        <span
                          x-show="src.directives && src.directives.passthrough === 'provider'"
                          class="px-1.5 py-0.5 rounded text-[10px] bg-cyan-50 dark:bg-cyan-950/60 text-cyan-700 dark:text-cyan-300 border border-cyan-200/60 dark:border-cyan-800/50"
                        >本机直连</span>
                        <span
                          x-show="src.directives && src.directives.expandProviders"
                          class="px-1.5 py-0.5 rounded text-[10px] bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200/60 dark:border-emerald-800/50"
                        >展开嵌套Provider</span>
                      </div>

                      <div class="flex flex-wrap items-center gap-1.5 sm:gap-2 shrink-0">
                        <span
                          x-show="src.userinfo"
                          class="px-2 py-0.5 rounded-md text-[10px] font-mono tabular-nums border inline-flex items-center gap-1.5"
                          x-bind:class="getTrafficAlertLevel(src.userinfo) === 'danger'
                            ? 'bg-red-50 dark:bg-red-950/60 text-red-700 dark:text-red-300 border-red-200/70 dark:border-red-800/60'
                            : (getTrafficAlertLevel(src.userinfo) === 'warn'
                              ? 'bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border-amber-200/70 dark:border-amber-800/60'
                              : 'bg-sky-50/90 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300 border-sky-200/60 dark:border-sky-800/50')"
                        >
                          <span x-text="formatTrafficSummaryText(src.userinfo)"></span>
                          <span x-show="formatExpireBadgeText(src.userinfo)" class="opacity-80" x-text="'· ' + formatExpireBadgeText(src.userinfo)"></span>
                        </span>
                        <span
                          x-show="src.status === 'ok'"
                          class="px-2 py-0.5 rounded-md text-[11px] font-mono bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200/60 dark:border-emerald-800/50 tabular-nums"
                          x-text="src.nodeCount + ' 节点' + (src.infoNodeCount > 0 ? ' (含 ' + src.infoNodeCount + ' 提示)' : '')"
                        ></span>
                        <span
                          x-show="src.status === 'passthrough'"
                          class="px-2 py-0.5 rounded-md text-[11px] bg-cyan-100/80 dark:bg-cyan-950/70 text-cyan-800 dark:text-cyan-300 border border-cyan-200/70 dark:border-cyan-800/60"
                        >本机直连 Provider</span>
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
                          x-show="Boolean(src.redirectUrl)"
                          {...{ 'x-on:click.stop': 'replaceSourceWithRedirectUrl(src)' }}
                          class="px-2.5 py-0.5 rounded-md text-[11px] font-semibold bg-emerald-600 hover:bg-emerald-500 text-white shadow-2xs transition-colors flex items-center gap-1"
                          title="将原地址自动注释归档，替换为 3xx 指向的新地址并立即重新体检"
                        >
                          <i class="fas fa-wand-magic-sparkles text-[10px]"></i>
                          <span>替换为新地址</span>
                        </button>
                        <span class="text-[11px] text-slate-400 dark:text-slate-500 hidden sm:inline" x-text="inspectedSourceIndex === src.index ? '收起详情' : '策略与源码'"></span>
                        <button
                          type="button"
                          {...{ 'x-on:click.stop': 'removeSingleSource(src)' }}
                          class="px-2 py-0.5 rounded-md text-[11px] font-medium border transition-colors"
                          x-bind:class="(src.status === 'ok' || src.status === 'passthrough')
                            ? 'bg-white dark:bg-slate-800 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-700 hover:text-red-600 dark:hover:text-red-400 hover:border-red-200'
                            : 'bg-red-50 dark:bg-red-950/60 text-red-600 dark:text-red-300 border-red-200 dark:border-red-800/70 hover:bg-red-100'"
                        >
                          移除
                        </button>
                      </div>
                    </div>

                    {/* Expanded Per-Source Drawer (NOTE: zero x-cloak inside x-for, zero array destructuring in x-for!) */}
                    <div
                      x-show="inspectedSourceIndex === src.index"
                      class="px-2.5 sm:px-3.5 py-3 border-t border-slate-200/70 dark:border-slate-800/80 bg-white/90 dark:bg-[#0b101b]/90 space-y-3 text-xs"
                    >
                      {/* Section 1: Per-Source Node Situation */}
                      <div class="space-y-2">
                        <div class="flex flex-wrap items-center justify-between gap-2">
                          <div class="flex flex-wrap items-center gap-1.5">
                            <span class="font-semibold text-slate-800 dark:text-slate-200">节点情况</span>
                            <span class="text-[11px] font-mono text-slate-500 dark:text-slate-400" x-text="'共解析 ' + (src.nodeCount || 0) + ' 个节点' + (src.infoNodeCount > 0 ? ('，其中提示占位 ' + src.infoNodeCount + ' 个') : '')"></span>
                            <span x-show="getSourceNodes(src).length > 0" class="text-[11px] text-slate-400 dark:text-slate-500">· 点击任意节点可查看源码</span>
                          </div>
                          <div class="flex flex-wrap items-center gap-1">
                            <template x-for="entry in toCountEntries(src.protocolCounts)" x-bind:key="entry.label">
                              <span class="px-2 py-0.5 rounded text-[10px] font-mono bg-primary-50 dark:bg-primary-950/60 text-primary-700 dark:text-primary-300 border border-primary-200/60 dark:border-primary-800/50" x-text="entry.label + ' ×' + entry.count"></span>
                            </template>
                            <template x-for="entry in toCountEntries(src.regionCounts)" x-bind:key="entry.label">
                              <span class="px-2 py-0.5 rounded text-[10px] font-mono bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300" x-text="entry.label + ' ×' + entry.count"></span>
                            </template>
                          </div>
                        </div>

                        <div
                          x-show="getSourceNodes(src).length === 0"
                          class="px-3 py-2.5 rounded-lg border text-xs space-y-2"
                          x-bind:class="src.status === 'failed'
                            ? 'bg-red-50/70 dark:bg-red-950/40 border-red-200/70 dark:border-red-900/60 text-red-700 dark:text-red-300'
                            : 'bg-slate-50 dark:bg-slate-900/60 border-slate-200/70 dark:border-slate-800 text-slate-500 dark:text-slate-400'"
                        >
                          <div class="flex flex-wrap items-center gap-2">
                            <span x-text="src.reason ? ('诊断结果：' + src.reason) : '该输入源未解析出可展示的节点。'"></span>
                            <span
                              x-show="Boolean(src.redirectHostHint)"
                              class="px-2 py-0.5 rounded bg-white/80 dark:bg-slate-900/80 border border-red-200/70 dark:border-red-800/60 font-mono text-[11px] text-slate-700 dark:text-slate-200"
                              x-text="'新地址目标: ' + (src.redirectHostHint || '')"
                            ></span>
                          </div>
                          <div x-show="Boolean(src.isRedirect3xx)" class="flex flex-wrap items-center gap-2 pt-0.5">
                            <button
                              type="button"
                              x-show="Boolean(src.redirectUrl)"
                              x-on:click="replaceSourceWithRedirectUrl(src)"
                              class="px-3 py-1 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white transition-colors flex items-center gap-1.5 shadow-2xs"
                            >
                              <i class="fas fa-wand-magic-sparkles text-[10px]"></i>
                              <span>一键替换为新地址（自动注释原地址）</span>
                            </button>
                            <button
                              type="button"
                              x-show="src.kind === 'remote' && !(src.directives && src.directives.redirect === 'follow')"
                              x-on:click="enableSourceRedirectFollow(src)"
                              class="px-2.5 py-1 rounded-lg text-xs font-medium bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:border-primary-400 transition-colors"
                            >
                              或保留原地址并开启 3xx 自动跟随 (@redirect=follow)
                            </button>
                          </div>
                        </div>

                        <div x-show="getSourceNodes(src).length > 0" class="max-h-60 sm:max-h-52 overflow-auto thin-scroll border border-slate-200/70 dark:border-slate-800 rounded-lg">
                          <table class="w-full text-left border-collapse text-xs">
                            <thead class="bg-slate-50 dark:bg-slate-900/90 text-slate-500 dark:text-slate-400 sticky top-0 z-10">
                              <tr>
                                <th class="hidden sm:table-cell py-1.5 px-2.5 font-medium">#</th>
                                <th class="py-1.5 px-2.5 font-medium">节点名称</th>
                                <th class="hidden sm:table-cell py-1.5 px-2.5 font-medium">协议 / 安全</th>
                                <th class="hidden sm:table-cell py-1.5 px-2.5 font-medium">地区</th>
                                <th class="py-1.5 px-2.5 font-medium text-right">操作</th>
                              </tr>
                            </thead>
                            <tbody class="divide-y divide-slate-100 dark:divide-slate-800/70 font-mono">
                              <template x-for="(sNode, sIdx) in getSourceNodes(src)" x-bind:key="sIdx">
                                <tr
                                  x-on:click="toggleInspectNode(sNode, 'source', sIdx)"
                                  title="点击查看该节点源码"
                                  class="cursor-pointer transition-colors"
                                  x-bind:class="isInspectedNode(sNode, 'source', sIdx)
                                    ? 'bg-primary-50/80 dark:bg-primary-950/35'
                                    : (isNodeRowExcluded(sNode)
                                      ? 'bg-slate-50/75 dark:bg-slate-900/45 hover:bg-slate-100/70 dark:hover:bg-slate-800/50'
                                      : 'hover:bg-slate-50/80 dark:hover:bg-slate-800/40')"
                                >
                                  <td
                                    class="hidden sm:table-cell py-1.5 px-2.5 tabular-nums"
                                    x-bind:class="isNodeRowExcluded(sNode) ? 'text-slate-300 dark:text-slate-600' : 'text-slate-400'"
                                    x-text="sIdx + 1"
                                  ></td>
                                  <td
                                    class="py-2 sm:py-1.5 px-2.5 font-sans font-medium max-w-[165px] sm:max-w-[220px]"
                                    x-bind:class="isNodeRowExcluded(sNode) ? 'text-slate-400 dark:text-slate-500' : 'text-slate-800 dark:text-slate-200'"
                                  >
                                    <div class="flex items-center gap-1.5">
                                      <i
                                        class="fas fa-code text-[10px] shrink-0 transition-colors hidden sm:inline-block"
                                        x-bind:class="isInspectedNode(sNode, 'source', sIdx) ? 'text-primary-600 dark:text-primary-400' : 'text-slate-300 dark:text-slate-600'"
                                      ></i>
                                      <span
                                        class="truncate"
                                        x-bind:class="isNodeRowExcluded(sNode) ? 'line-through decoration-slate-400 dark:decoration-slate-500 text-slate-400 dark:text-slate-500' : ''"
                                        x-text="sNode.name"
                                      ></span>
                                      <span
                                        x-show="sNode.dialerProxy"
                                        class="hidden sm:inline-block shrink-0 px-1.5 py-0.2 rounded text-[10px] font-mono bg-fuchsia-50 dark:bg-fuchsia-950/70 text-fuchsia-700 dark:text-fuchsia-300 border border-fuchsia-200/60 dark:border-fuchsia-800/50"
                                        x-bind:class="isNodeRowExcluded(sNode) ? 'opacity-50' : ''"
                                        x-bind:title="'链式前置代理: ' + (sNode.dialerProxy || '')"
                                        x-text="'⛓ ' + (sNode.dialerProxy || '')"
                                      ></span>
                                      <span
                                        x-show="sNode.unsupportedClients && sNode.unsupportedClients.length > 0"
                                        class="hidden sm:inline-block shrink-0 px-1.5 py-0.2 rounded text-[10px] bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400"
                                        x-bind:class="isNodeRowExcluded(sNode) ? 'opacity-55' : ''"
                                        x-bind:title="'导出到以下客户端时将自动安全跳过: ' + ((sNode.unsupportedClients || []).join(', '))"
                                      >部分端兼容</span>
                                      <span x-show="sNode.isInfoHint" class="shrink-0 px-1.5 py-0.2 rounded text-[10px] bg-amber-100 dark:bg-amber-950/70 text-amber-700 dark:text-amber-300">提示占位</span>
                                      <span
                                        x-show="typeof nodeDelayMap[sNode.name] === 'number' && nodeDelayMap[sNode.name] > 0"
                                        class="shrink-0 px-1.5 py-0.2 rounded text-[10px] font-mono bg-emerald-50 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300"
                                        x-bind:class="isNodeRowExcluded(sNode) ? 'opacity-55' : ''"
                                        x-text="nodeDelayMap[sNode.name] + 'ms'"
                                      ></span>
                                      <span
                                        x-show="nodeDelayMap[sNode.name] === -1"
                                        class="shrink-0 px-1.5 py-0.2 rounded text-[10px] font-mono bg-red-100 dark:bg-red-950/70 text-red-700 dark:text-red-300"
                                        x-bind:class="isNodeRowExcluded(sNode) ? 'opacity-55' : ''"
                                      >超时</span>
                                      <span
                                        x-show="!sNode.isInfoHint && Boolean(getNodeIpBadgeText(sNode, sIdx))"
                                        class="hidden sm:inline-block shrink-0 px-1.5 py-0.2 rounded text-[10px] font-mono border"
                                        x-bind:class="getNodeIpBadgeClass(sNode, sIdx) + (isNodeRowExcluded(sNode) ? ' opacity-55' : '')"
                                        x-text="getNodeIpBadgeText(sNode, sIdx)"
                                      ></span>
                                    </div>
                                    <div
                                      class="sm:hidden flex flex-wrap items-center gap-1 mt-0.5 font-mono text-[10px] font-normal"
                                      x-bind:class="isNodeRowExcluded(sNode) ? 'text-slate-400 dark:text-slate-600 opacity-70' : 'text-slate-500 dark:text-slate-400'"
                                    >
                                      <span class="px-1 py-0.2 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300" x-text="sNode.protocol"></span>
                                      <span x-text="sNode.region"></span>
                                      <span
                                        x-show="!sNode.isInfoHint && Boolean(getNodeIpBadgeText(sNode, sIdx))"
                                        class="px-1 py-0.2 rounded border"
                                        x-bind:class="getNodeIpBadgeClass(sNode, sIdx)"
                                        x-text="getNodeIpBadgeText(sNode, sIdx)"
                                      ></span>
                                    </div>
                                  </td>
                                  <td
                                    class="hidden sm:table-cell py-1.5 px-2.5 text-[11px]"
                                    x-bind:class="isNodeRowExcluded(sNode) ? 'text-slate-400 dark:text-slate-500 opacity-70' : 'text-slate-600 dark:text-slate-300'"
                                  >
                                    <span class="px-1.5 py-0.2 rounded bg-slate-100 dark:bg-slate-800" x-text="sNode.protocol"></span>
                                    <span class="ml-1 text-[10px] text-slate-400" x-text="(sNode.transport || 'TCP') + (sNode.security && sNode.security !== 'NONE' ? (' · ' + sNode.security) : '')"></span>
                                  </td>
                                  <td
                                    class="hidden sm:table-cell py-1.5 px-2.5"
                                    x-bind:class="isNodeRowExcluded(sNode) ? 'text-slate-400 dark:text-slate-500 opacity-65' : 'text-slate-600 dark:text-slate-400'"
                                    x-text="sNode.region"
                                  ></td>
                                  <td class="py-2 sm:py-1.5 px-2 sm:px-2.5 text-right font-sans whitespace-nowrap">
                                    <div class="inline-flex items-center justify-end gap-0.5 sm:gap-1">
                                      <button
                                        type="button"
                                        x-show="!sNode.isInfoHint"
                                        {...{ 'x-on:click.stop': "toggleProbeNodeIp(sNode, 'source', sIdx)" }}
                                        class="px-1.5 sm:px-2 py-1 sm:py-0.5 rounded text-[11px] transition-colors inline-flex items-center gap-1"
                                        x-bind:class="isInspectedIpNode(sNode, 'source', sIdx)
                                          ? 'bg-cyan-600 text-white font-medium'
                                          : (isNodeRowExcluded(sNode)
                                            ? 'text-slate-400 dark:text-slate-500 hover:text-cyan-700 dark:hover:text-cyan-400 hover:bg-cyan-50 dark:hover:bg-cyan-950/50'
                                            : 'text-cyan-700 dark:text-cyan-400 hover:bg-cyan-50 dark:hover:bg-cyan-950/50')"
                                        title="通过 ip.sb 与 ipx.al 探查该节点 IP、ASN 与纯净度评分"
                                      >
                                        <i class="fas text-[10px]" x-bind:class="isNodeIpProbing(sNode, sIdx) ? 'fa-spinner fa-spin' : 'fa-shield-halved'"></i>
                                        <span class="hidden sm:inline" x-text="isInspectedIpNode(sNode, 'source', sIdx) ? '收起IP' : 'IP 质量'"></span>
                                        <span class="sm:hidden">IP</span>
                                      </button>
                                      <button
                                        type="button"
                                        {...{ 'x-on:click.stop': 'openSingleNodeQrModal(sNode, sIdx)' }}
                                        class="px-1.5 sm:px-2 py-1 sm:py-0.5 rounded text-[11px] transition-colors inline-flex items-center gap-1"
                                        x-bind:class="isNodeRowExcluded(sNode)
                                          ? 'text-slate-400 dark:text-slate-500 hover:text-primary-600 dark:hover:text-primary-400 hover:bg-primary-50 dark:hover:bg-primary-950/50'
                                          : 'text-slate-600 dark:text-slate-300 hover:text-primary-600 dark:hover:text-primary-400 hover:bg-primary-50 dark:hover:bg-primary-950/50'"
                                        title="生成该单节点分享二维码（纯本地离线生成，零云端请求）"
                                      >
                                        <i class="fas fa-qrcode text-[11px] sm:text-[10px]"></i>
                                        <span class="hidden sm:inline">二维码</span>
                                      </button>
                                      <button
                                        type="button"
                                        {...{ 'x-on:click.stop': "toggleInspectNode(sNode, 'source', sIdx)" }}
                                        class="hidden sm:inline-block px-2 py-0.5 rounded text-[11px] transition-colors"
                                        x-bind:class="isInspectedNode(sNode, 'source', sIdx)
                                          ? 'bg-primary-600 text-white font-medium'
                                          : (isNodeRowExcluded(sNode)
                                            ? 'text-slate-400 dark:text-slate-500 hover:text-primary-600 dark:hover:text-primary-400 hover:bg-primary-50 dark:hover:bg-primary-950/50'
                                            : 'text-primary-600 dark:text-primary-400 hover:bg-primary-50 dark:hover:bg-primary-950/50')"
                                        x-text="isInspectedNode(sNode, 'source', sIdx) ? '收起源码' : '源码'"
                                      ></button>
                                      <button
                                        type="button"
                                        x-show="sNode.removableSingle && !isNodeRowExcluded(sNode)"
                                        {...{ 'x-on:click.stop': 'removeSingleNode(sNode)' }}
                                        class="px-1.5 sm:px-2 py-1 sm:py-0.5 rounded text-[11px] text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50"
                                      >
                                        <span class="hidden sm:inline">移除该行</span>
                                        <span class="sm:hidden">移除</span>
                                      </button>
                                      <button
                                        type="button"
                                        x-show="!sNode.removableSingle || isNodeRowExcluded(sNode)"
                                        {...{ 'x-on:click.stop': 'excludeSingleNode(sNode)' }}
                                        class="px-1.5 sm:px-2 py-1 sm:py-0.5 rounded text-[11px] transition-colors"
                                        x-bind:class="isNodeRowExcluded(sNode)
                                          ? 'text-slate-700 dark:text-slate-200 bg-slate-200/80 dark:bg-slate-800 hover:text-emerald-700 dark:hover:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/60 font-medium'
                                          : 'text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50'"
                                        x-text="isNodeRowExcluded(sNode) ? '撤销屏蔽' : '屏蔽节点'"
                                      ></button>
                                    </div>
                                  </td>
                                </tr>
                              </template>
                            </tbody>
                          </table>
                        </div>

                        <NodeSourceViewer
                          showExpr="inspectedNodeContext === 'source' && inspectedNodeSourceIndex === src.index && Boolean(inspectedNodeKey)"
                          containerClass="rounded-xl border border-primary-200/80 dark:border-primary-800/70 p-3 bg-slate-50/80 dark:bg-[#070b12]"
                        />
                        <NodeIpProbeViewer
                          showExpr="inspectedIpContext === 'source' && inspectedIpSourceIndex === src.index && Boolean(inspectedIpKey)"
                          containerClass="rounded-xl border border-cyan-200/80 dark:border-cyan-800/70 p-3 bg-slate-50/80 dark:bg-[#070b12]"
                        />
                      </div>
                      <SourcePolicyForm />
                    </div>
                  </div>
                </template>
              </div>
            </div>
);
