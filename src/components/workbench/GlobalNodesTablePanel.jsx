/** @jsxRuntime automatic */
/** @jsxImportSource hono/jsx */
import { NodeSourceViewer, NodeIpProbeViewer } from './NodeInspectViewers.jsx';

export const GlobalNodesTablePanel = () => (
  <div class="space-y-2.5">
    {/* Interactive Protocol & Region Quick-Filter Chips (Single-row horizontal swipeable ribbon on mobile, wrapped on sm+) */}
    <div
      class="flex flex-nowrap sm:flex-wrap items-center gap-1.5 overflow-x-auto sm:overflow-visible no-scrollbar pb-0.5 sm:pb-0 -mx-1 px-1 sm:mx-0 sm:px-0"
      x-show="toCountEntries(previewData?.protocolCounts).length > 0"
    >
      <span class="text-[11px] font-medium text-slate-400 dark:text-slate-500 mr-0.5 shrink-0">快捷筛选:</span>
      <template x-for="entry in toCountEntries(previewData?.protocolCounts)" x-bind:key="entry.label">
        <button
          type="button"
          x-on:click="toggleQuickNodeSearch(entry.label)"
          class="shrink-0 px-2.5 py-1 sm:py-0.5 rounded-lg text-xs font-mono border tabular-nums transition-colors"
          x-bind:class="isQuickNodeSearchActive(entry.label)
            ? 'bg-primary-600 text-white border-primary-600 shadow-2xs'
            : 'bg-primary-50/80 dark:bg-primary-950/50 text-primary-700 dark:text-primary-300 border-primary-200/60 dark:border-primary-800/50 hover:border-primary-400'"
          title="点击按该协议快速筛选节点清单"
        >
          <span x-text="entry.label"></span>
          <span class="ml-1 opacity-75" x-text="'×' + entry.count"></span>
        </button>
      </template>
      <template x-for="entry in toCountEntries(previewData?.regionCounts)" x-bind:key="entry.label">
        <button
          type="button"
          x-on:click="toggleQuickNodeSearch(entry.label)"
          class="shrink-0 px-2.5 py-1 sm:py-0.5 rounded-lg text-xs font-mono border tabular-nums transition-colors"
          x-bind:class="isQuickNodeSearchActive(entry.label)
            ? 'bg-slate-800 text-white border-slate-800 dark:bg-slate-200 dark:text-slate-900 dark:border-slate-200 shadow-2xs'
            : 'bg-slate-100/90 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 border-slate-200/70 dark:border-slate-700/70 hover:border-slate-400'"
          title="点击按该地区快速筛选节点清单"
        >
          <span x-text="entry.label"></span>
          <span class="ml-1 opacity-70" x-text="'×' + entry.count"></span>
        </button>
      </template>
    </div>

    {/* Top-Mounted Merged Node List & Instant Search Bar (Toolbar stays visible when table is collapsed) */}
    <div
      id="preview-nodes-table-wrap"
      x-show="(previewData?.nodes?.length || 0) > 0"
      class="border border-slate-200/80 dark:border-slate-800 rounded-xl overflow-hidden bg-white/70 dark:bg-[#0c111d]/70"
    >
      <div
        class="px-2.5 sm:px-3 py-2 bg-slate-50/90 dark:bg-slate-900/75 flex flex-wrap items-center gap-2"
        x-bind:class="showPreviewNodesTable ? 'border-b border-slate-200/70 dark:border-slate-800' : ''"
      >
        <span class="order-1 sm:order-none h-7 text-xs font-semibold text-slate-700 dark:text-slate-200 shrink-0 inline-flex items-center gap-1.5">
          <i class="fas fa-list-ul text-[11px] text-primary-500 leading-none"></i>
          <span>节点清单</span>
        </span>
        <div class="order-3 sm:order-none relative w-full sm:w-auto sm:flex-1 sm:min-w-[180px]">
          <span class="pointer-events-none absolute inset-y-0 left-0 pl-2.5 flex items-center text-slate-400">
            <i class="fas fa-search text-[11px] leading-none"></i>
          </span>
          <input
            id="preview-node-search-input"
            type="text"
            x-model="nodeSearchQuery"
            x-on:input="if (!showPreviewNodesTable) showPreviewNodesTable = true"
            placeholder="在节点清单中按节点名、协议、地区即时检索…"
            class="h-8 sm:h-7 w-full pl-7 pr-7 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 focus:outline-none focus:border-primary-500"
          />
          <button
            type="button"
            x-show="Boolean(nodeSearchQuery)"
            x-on:click="nodeSearchQuery = ''"
            class="absolute inset-y-0 right-0 w-7 flex items-center justify-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition-colors"
            title="清空搜索词"
          >
            <i class="fas fa-times text-[10px] leading-none"></i>
          </button>
        </div>
        <select
          id="preview-node-source-select"
          x-show="(previewData?.sources?.length || 0) > 1"
          {...{ 'x-model.number': 'selectedSourceFilter' }}
          x-on:change="if (!showPreviewNodesTable) showPreviewNodesTable = true"
          aria-label="按输入源筛选节点"
          class="order-4 sm:order-none h-8 sm:h-7 px-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 focus:outline-none focus:border-primary-500 flex-1 sm:flex-none sm:max-w-[180px] min-w-0 shrink-0"
        >
          <option value="0">全部来源</option>
          <template x-for="sOpt in (previewData?.sources || [])" x-bind:key="sOpt.index">
            <option x-bind:value="sOpt.index" x-text="'#' + sOpt.index + ' · ' + (sOpt.label || sOpt.kindLabel || '输入源') + ' (' + (sOpt.nodeCount || 0) + ')'"></option>
          </template>
        </select>
        <button
          type="button"
          x-show="Boolean(nodeSearchQuery) || Number(selectedSourceFilter) > 0"
          x-on:click="clearNodeListFilters()"
          class="order-5 sm:order-none h-8 sm:h-7 px-2.5 rounded-lg text-[11px] font-medium bg-slate-200/70 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:text-primary-600 dark:hover:text-primary-400 transition-colors inline-flex items-center justify-center leading-none shrink-0"
        >
          清除筛选
        </button>
        <button
          id="toggle-preview-nodes-btn"
          type="button"
          x-on:click="togglePreviewNodesTable()"
          x-bind:aria-expanded="String(Boolean(showPreviewNodesTable))"
          class="order-2 sm:order-none ml-auto sm:ml-0 h-7 px-2.5 rounded-lg text-xs font-medium border transition-colors inline-flex items-center justify-center gap-1.5 leading-none shrink-0"
          x-bind:class="showPreviewNodesTable
            ? 'bg-slate-800 text-white border-slate-800 dark:bg-slate-200 dark:text-slate-900 dark:border-slate-200'
            : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700'"
          x-bind:title="showPreviewNodesTable ? '收起节点清单列表' : '展开节点清单列表'"
        >
          <span class="font-mono tabular-nums leading-none" x-text="getNodesTableToggleLabel()"></span>
          <i
            class="fas fa-chevron-down text-[10px] leading-none transition-transform duration-150"
            x-bind:class="showPreviewNodesTable ? 'rotate-180' : ''"
          ></i>
        </button>
      </div>
      <div id="preview-nodes-table-body" x-show="showPreviewNodesTable">
      <div class="max-h-80 sm:max-h-72 overflow-y-auto thin-scroll">
                <table class="w-full text-left border-collapse text-xs">
                  <thead class="bg-slate-50 dark:bg-slate-900/90 text-slate-500 dark:text-slate-400 sticky top-0 z-10">
                    <tr>
                      <th class="hidden sm:table-cell py-2 px-3 font-medium">#</th>
                      <th class="py-2 px-2.5 sm:px-3 font-medium">节点名称</th>
                      <th class="hidden sm:table-cell py-2 px-3 font-medium">协议</th>
                      <th class="hidden sm:table-cell py-2 px-3 font-medium">地区</th>
                      <th class="hidden sm:table-cell py-2 px-3 font-medium">来源</th>
                      <th class="py-2 px-2.5 sm:px-3 font-medium text-right">操作</th>
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-slate-100 dark:divide-slate-800/70 font-mono">
                    <template x-for="(node, nIdx) in getFilteredPreviewNodes()" x-bind:key="nIdx">
                      <tr
                        x-on:click="toggleInspectNode(node, 'global', nIdx)"
                        title="点击查看该节点源码"
                        class="cursor-pointer transition-colors"
                        x-bind:class="isInspectedNode(node, 'global', nIdx)
                          ? 'bg-primary-50/80 dark:bg-primary-950/35'
                          : (isNodeRowExcluded(node)
                            ? 'bg-slate-50/75 dark:bg-slate-900/45 hover:bg-slate-100/70 dark:hover:bg-slate-800/50'
                            : 'hover:bg-slate-50/80 dark:hover:bg-slate-800/40')"
                      >
                        <td
                          class="hidden sm:table-cell py-1.5 px-3 tabular-nums"
                          x-bind:class="isNodeRowExcluded(node) ? 'text-slate-300 dark:text-slate-600' : 'text-slate-400'"
                          x-text="nIdx + 1"
                        ></td>
                        <td
                          class="py-2 sm:py-1.5 px-2.5 sm:px-3 font-sans font-medium max-w-[175px] sm:max-w-[220px]"
                          x-bind:class="isNodeRowExcluded(node) ? 'text-slate-400 dark:text-slate-500' : 'text-slate-800 dark:text-slate-200'"
                        >
                          <div class="flex items-center gap-1.5 min-w-0">
                            <i
                              class="fas fa-code text-[10px] shrink-0 transition-colors hidden sm:inline-block"
                              x-bind:class="isInspectedNode(node, 'global', nIdx) ? 'text-primary-600 dark:text-primary-400' : 'text-slate-300 dark:text-slate-600'"
                            ></i>
                            <span
                              class="truncate"
                              x-bind:class="isNodeRowExcluded(node) ? 'line-through decoration-slate-400 dark:decoration-slate-500 text-slate-400 dark:text-slate-500' : ''"
                              x-text="node.name"
                            ></span>
                            <span
                              x-show="node.dialerProxy"
                              class="hidden sm:inline-block shrink-0 px-1.5 py-0.5 rounded text-[10px] font-mono bg-fuchsia-50 dark:bg-fuchsia-950/70 text-fuchsia-700 dark:text-fuchsia-300 border border-fuchsia-200/60 dark:border-fuchsia-800/50"
                              x-bind:class="isNodeRowExcluded(node) ? 'opacity-50' : ''"
                              x-bind:title="'链式前置代理: ' + (node.dialerProxy || '')"
                              x-text="'⛓ ' + (node.dialerProxy || '')"
                            ></span>
                            <span
                              x-show="node.unsupportedClients && node.unsupportedClients.length > 0"
                              class="hidden sm:inline-block shrink-0 px-1.5 py-0.5 rounded text-[10px] bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400"
                              x-bind:class="isNodeRowExcluded(node) ? 'opacity-55' : ''"
                              x-bind:title="'导出到以下客户端时将自动安全跳过: ' + ((node.unsupportedClients || []).join(', '))"
                            >部分端兼容</span>
                            <span x-show="node.isInfoHint" class="shrink-0 px-1.5 py-0.5 rounded text-[10px] bg-amber-100 dark:bg-amber-950/70 text-amber-700 dark:text-amber-300">提示占位</span>
                            <span
                              x-show="nodeDelayMap[node.name] === 'testing'"
                              class="shrink-0 px-1.5 py-0.5 rounded text-[10px] font-mono bg-slate-100 dark:bg-slate-800 text-slate-500"
                            >测速中…</span>
                            <span
                              x-show="typeof nodeDelayMap[node.name] === 'number' && nodeDelayMap[node.name] > 0"
                              class="shrink-0 px-1.5 py-0.5 rounded text-[10px] font-mono tabular-nums"
                              x-bind:class="(nodeDelayMap[node.name] < 350 ? 'bg-emerald-50 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300' : 'bg-amber-50 dark:bg-amber-950/70 text-amber-700 dark:text-amber-300') + (isNodeRowExcluded(node) ? ' opacity-55' : '')"
                              x-text="nodeDelayMap[node.name] + 'ms'"
                            ></span>
                            <span
                              x-show="nodeDelayMap[node.name] === -1"
                              class="shrink-0 px-1.5 py-0.5 rounded text-[10px] font-mono bg-red-100 dark:bg-red-950/70 text-red-700 dark:text-red-300"
                              x-bind:class="isNodeRowExcluded(node) ? 'opacity-55' : ''"
                            >超时不通</span>
                            <span
                              x-show="!node.isInfoHint && Boolean(getNodeIpBadgeText(node, nIdx))"
                              class="hidden sm:inline-block shrink-0 px-1.5 py-0.5 rounded text-[10px] font-mono border"
                              x-bind:class="getNodeIpBadgeClass(node, nIdx) + (isNodeRowExcluded(node) ? ' opacity-55' : '')"
                              x-text="getNodeIpBadgeText(node, nIdx)"
                            ></span>
                          </div>
                          {/* Compact Mobile Sub-line: Protocol · Region · Source · IP Badge (Zero Horizontal Scroll at 360px) */}
                          <div
                            class="sm:hidden flex flex-wrap items-center gap-1 mt-0.5 font-mono text-[10px] font-normal"
                            x-bind:class="isNodeRowExcluded(node) ? 'text-slate-400 dark:text-slate-600 opacity-70' : 'text-slate-500 dark:text-slate-400'"
                          >
                            <span class="px-1 py-0.2 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300" x-text="node.protocol"></span>
                            <span x-text="node.region"></span>
                            <span x-show="node.sourceIndex" x-text="node.sourceIndex ? ('· #' + node.sourceIndex) : ''"></span>
                            <span
                              x-show="!node.isInfoHint && Boolean(getNodeIpBadgeText(node, nIdx))"
                              class="px-1 py-0.2 rounded border"
                              x-bind:class="getNodeIpBadgeClass(node, nIdx)"
                              x-text="getNodeIpBadgeText(node, nIdx)"
                            ></span>
                          </div>
                        </td>
                        <td class="hidden sm:table-cell py-1.5 px-3">
                          <span
                            class="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[11px]"
                            x-bind:class="isNodeRowExcluded(node) ? 'text-slate-400 dark:text-slate-500 opacity-70' : 'text-slate-700 dark:text-slate-300'"
                            x-text="node.protocol"
                          ></span>
                        </td>
                        <td
                          class="hidden sm:table-cell py-1.5 px-3"
                          x-bind:class="isNodeRowExcluded(node) ? 'text-slate-400 dark:text-slate-500 opacity-65' : 'text-slate-600 dark:text-slate-400'"
                          x-text="node.region"
                        ></td>
                        <td
                          class="hidden sm:table-cell py-1.5 px-3 text-[11px]"
                          x-bind:class="isNodeRowExcluded(node) ? 'text-slate-400 dark:text-slate-600' : 'text-slate-500 dark:text-slate-400'"
                          x-text="node.sourceIndex ? ('#' + node.sourceIndex) : '-'"
                        ></td>
                        <td class="py-2 sm:py-1.5 px-2 sm:px-3 text-right font-sans whitespace-nowrap">
                          <div class="inline-flex items-center justify-end gap-0.5 sm:gap-1">
                            <button
                              type="button"
                              x-show="!node.isInfoHint"
                              {...{ 'x-on:click.stop': "toggleProbeNodeIp(node, 'global', nIdx)" }}
                              class="px-1.5 sm:px-2 py-1 sm:py-0.5 rounded text-[11px] transition-colors inline-flex items-center gap-1"
                              x-bind:class="isInspectedIpNode(node, 'global', nIdx)
                                ? 'bg-cyan-600 text-white font-medium'
                                : (isNodeRowExcluded(node)
                                  ? 'text-slate-400 dark:text-slate-500 hover:text-cyan-700 dark:hover:text-cyan-400 hover:bg-cyan-50 dark:hover:bg-cyan-950/50'
                                  : 'text-cyan-700 dark:text-cyan-400 hover:bg-cyan-50 dark:hover:bg-cyan-950/50')"
                              title="通过 ip.sb 与 ipx.al 探查该节点 IP、ASN 与纯净度评分"
                            >
                              <i class="fas text-[10px]" x-bind:class="isNodeIpProbing(node, nIdx) ? 'fa-spinner fa-spin' : 'fa-shield-halved'"></i>
                              <span class="hidden sm:inline" x-text="isInspectedIpNode(node, 'global', nIdx) ? '收起IP' : 'IP 质量'"></span>
                              <span class="sm:hidden">IP</span>
                            </button>
                            <button
                              type="button"
                              {...{ 'x-on:click.stop': 'openSingleNodeQrModal(node, nIdx)' }}
                              class="px-1.5 sm:px-2 py-1 sm:py-0.5 rounded text-[11px] transition-colors inline-flex items-center gap-1"
                              x-bind:class="isNodeRowExcluded(node)
                                ? 'text-slate-400 dark:text-slate-500 hover:text-primary-600 dark:hover:text-primary-400 hover:bg-primary-50 dark:hover:bg-primary-950/50'
                                : 'text-slate-600 dark:text-slate-300 hover:text-primary-600 dark:hover:text-primary-400 hover:bg-primary-50 dark:hover:bg-primary-950/50'"
                              title="生成该单节点分享二维码（纯本地离线生成，零云端请求）"
                            >
                              <i class="fas fa-qrcode text-[11px] sm:text-[10px]"></i>
                              <span class="hidden sm:inline">二维码</span>
                            </button>
                            <button
                              type="button"
                              {...{ 'x-on:click.stop': "toggleInspectNode(node, 'global', nIdx)" }}
                              class="hidden sm:inline-block px-2 py-0.5 rounded text-[11px] transition-colors"
                              x-bind:class="isInspectedNode(node, 'global', nIdx)
                                ? 'bg-primary-600 text-white font-medium'
                                : (isNodeRowExcluded(node)
                                  ? 'text-slate-400 dark:text-slate-500 hover:text-primary-600 dark:hover:text-primary-400 hover:bg-primary-50 dark:hover:bg-primary-950/50'
                                  : 'text-primary-600 dark:text-primary-400 hover:bg-primary-50 dark:hover:bg-primary-950/50')"
                              x-text="isInspectedNode(node, 'global', nIdx) ? '收起源码' : '源码'"
                            ></button>
                            <button
                              type="button"
                              x-show="node.removableSingle && !isNodeRowExcluded(node)"
                              {...{ 'x-on:click.stop': 'removeSingleNode(node)' }}
                              class="px-1.5 sm:px-2 py-1 sm:py-0.5 rounded text-[11px] text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50 transition-colors"
                            >
                              <span class="hidden sm:inline">移除该行</span>
                              <span class="sm:hidden">移除</span>
                            </button>
                            <button
                              type="button"
                              x-show="!node.removableSingle || isNodeRowExcluded(node)"
                              {...{ 'x-on:click.stop': 'excludeSingleNode(node)' }}
                              class="px-1.5 sm:px-2 py-1 sm:py-0.5 rounded text-[11px] transition-colors"
                              x-bind:class="isNodeRowExcluded(node)
                                ? 'text-slate-700 dark:text-slate-200 bg-slate-200/80 dark:bg-slate-800 hover:text-emerald-700 dark:hover:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/60 font-medium'
                                : 'text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50'"
                              x-bind:title="isNodeRowExcluded(node) ? '点击立即撤销屏蔽并恢复该节点' : '将该节点加入动态屏蔽名单（可随时在当前行撤销）'"
                              x-text="isNodeRowExcluded(node) ? '撤销屏蔽' : '屏蔽节点'"
                            ></button>
                            <button
                              type="button"
                              x-show="!node.removableSingle && node.sourceIndex"
                              {...{ 'x-on:click.stop': 'openInspectSourceByIndex(node.sourceIndex)' }}
                              class="hidden sm:inline-block px-1.5 py-0.5 rounded text-[11px] text-slate-500 dark:text-slate-400 hover:text-primary-600 dark:hover:text-primary-400 transition-colors"
                            >
                              查看源
                            </button>
                          </div>
                        </td>
                      </tr>
                    </template>
                    <tr x-show="getFilteredPreviewNodes().length === 0">
                      <td colspan="6" class="py-5 px-3 text-center font-sans text-xs text-slate-400 dark:text-slate-500">
                        <span>未找到匹配当前筛选条件的节点，</span>
                        <button type="button" x-on:click="clearNodeListFilters()" class="text-primary-600 dark:text-primary-400 hover:underline font-medium">点击清除筛选</button>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <NodeSourceViewer
                showExpr="inspectedNodeContext === 'global' && Boolean(inspectedNodeKey)"
                containerClass="border-t border-slate-200/80 dark:border-slate-800 p-2.5 sm:p-3 bg-slate-50/70 dark:bg-[#080d17]"
              />
              <NodeIpProbeViewer
                showExpr="inspectedIpContext === 'global' && Boolean(inspectedIpKey)"
                containerClass="border-t border-cyan-200/80 dark:border-cyan-800/70 p-2.5 sm:p-3 bg-slate-50/70 dark:bg-[#080d17]"
              />
      </div>
    </div>
  </div>
);
