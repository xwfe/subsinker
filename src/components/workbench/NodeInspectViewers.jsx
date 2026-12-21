/** @jsxRuntime automatic */
/** @jsxImportSource hono/jsx */

  // Reusable per-node multi-format source viewer (NOTE: zero x-cloak so it works safely inside x-for templates!)
export const NodeSourceViewer = ({ showExpr, containerClass }) => (
    <div x-show={showExpr} class={`space-y-2 text-xs ${containerClass}`}>
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="flex flex-wrap items-center gap-1.5 min-w-0">
          <i class="fas fa-file-code text-primary-500 text-xs"></i>
          <span class="font-semibold text-slate-800 dark:text-slate-100 truncate max-w-[240px]" x-text="(inspectedNodeDetail && inspectedNodeDetail.name) || (inspectedNodeSummary && inspectedNodeSummary.name) || '节点源码'"></span>
          <span
            class="px-1.5 py-0.5 rounded text-[10px] font-mono bg-primary-50 dark:bg-primary-950/60 text-primary-700 dark:text-primary-300 border border-primary-200/60 dark:border-primary-800/50"
            x-text="((inspectedNodeDetail && inspectedNodeDetail.protocol) || (inspectedNodeSummary && inspectedNodeSummary.protocol) || '') + (((inspectedNodeDetail && inspectedNodeDetail.security) && inspectedNodeDetail.security !== 'NONE') ? (' · ' + inspectedNodeDetail.security) : '')"
          ></span>
          <span
            x-show="(inspectedNodeDetail && inspectedNodeDetail.sourceIndex) || (inspectedNodeSummary && inspectedNodeSummary.sourceIndex)"
            class="text-[11px] font-mono text-slate-400"
            x-text="'来源 #' + ((inspectedNodeDetail && inspectedNodeDetail.sourceIndex) || (inspectedNodeSummary && inspectedNodeSummary.sourceIndex)) + ((inspectedNodeDetail && inspectedNodeDetail.startLine) ? (' · L' + inspectedNodeDetail.startLine) : '')"
          ></span>
        </div>

        <div class="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            x-show="inspectedNodeDetail && inspectedNodeDetail.startLine"
            x-on:click="jumpToSourceLine(inspectedNodeDetail)"
            class="px-2 py-0.5 rounded-md text-[11px] font-medium bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-primary-600 dark:hover:text-primary-400 transition-colors"
          >
            定位来源行
          </button>
          <button
            type="button"
            x-show="inspectedNodeSummary && !inspectedNodeSummary.isInfoHint"
            x-on:click="toggleProbeNodeIp(inspectedNodeSummary, inspectedNodeContext || 'global', inspectedNodeOrdinal)"
            class="px-2 py-0.5 rounded-md text-[11px] font-medium bg-cyan-50/90 dark:bg-cyan-950/60 border border-cyan-200/80 dark:border-cyan-800/70 text-cyan-700 dark:text-cyan-300 hover:bg-cyan-100/80 dark:hover:bg-cyan-900/60 transition-colors flex items-center gap-1"
            title="通过 ip.sb 与 ipx.al 探查该节点 IP、地理位置、ASN 与纯净度"
          >
            <i class="fas fa-shield-halved text-[10px]"></i>
            <span>IP 质量</span>
          </button>
          <button
            type="button"
            x-show="!inspectedNodeLoading && !inspectedNodeError && inspectedNodeSummary"
            x-on:click="openSingleNodeQrModal(inspectedNodeSummary)"
            class="px-2 py-0.5 rounded-md text-[11px] font-medium bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:text-primary-600 dark:hover:text-primary-400 transition-colors flex items-center gap-1"
            title="离线生成该单节点分享二维码"
          >
            <i class="fas fa-qrcode text-[10px]"></i>
            <span>分享二维码</span>
          </button>
          <button
            type="button"
            x-show="!inspectedNodeLoading && !inspectedNodeError && Boolean(getActiveNodeSourceText())"
            x-on:click="copyActiveNodeSource()"
            class="px-2.5 py-0.5 rounded-md text-[11px] font-medium bg-primary-600 hover:bg-primary-500 text-white transition-colors flex items-center gap-1"
          >
            <i class="fas fa-copy text-[10px]"></i>
            <span>复制节点源码</span>
          </button>
          <button
            type="button"
            x-on:click="closeInspectedNode()"
            class="px-2 py-0.5 rounded-md text-[11px] text-slate-500 dark:text-slate-400 hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors"
          >
            收起
          </button>
        </div>
      </div>

      <div x-show="inspectedNodeLoading" class="py-3 text-center text-slate-500 dark:text-slate-400 font-mono text-[11px]">
        <i class="fas fa-spinner fa-spin mr-1.5 text-primary-500"></i>
        <span>正在解析该节点完整源码…</span>
      </div>

      <div
        x-show="!inspectedNodeLoading && inspectedNodeError"
        class="px-3 py-2 rounded-lg bg-red-50/80 dark:bg-red-950/40 border border-red-200/70 dark:border-red-900/60 text-red-700 dark:text-red-300 text-xs"
        x-text="inspectedNodeError"
      ></div>

      <div x-show="!inspectedNodeLoading && !inspectedNodeError && inspectedNodeDetail" class="space-y-2">
        <div class="flex flex-wrap items-center gap-1">
          <template x-for="tab in getAvailableNodeFormatTabs()" x-bind:key="tab.id">
            <button
              type="button"
              x-on:click="inspectedNodeFormat = tab.id"
              class="px-2 py-0.5 rounded-md text-[11px] font-mono border transition-colors"
              x-bind:class="inspectedNodeFormat === tab.id
                ? 'bg-slate-800 text-white border-slate-800 dark:bg-slate-200 dark:text-slate-900 dark:border-slate-200 font-semibold'
                : 'bg-white dark:bg-slate-800/90 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-primary-400'"
              x-text="tab.label"
            ></button>
          </template>
        </div>

        <pre
          class="max-h-56 overflow-auto thin-scroll rounded-lg border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-[#05080f] p-2.5 font-mono text-[11px] leading-relaxed text-slate-800 dark:text-slate-200 whitespace-pre-wrap break-all select-text"
          x-text="getActiveNodeSourceText()"
        ></pre>
      </div>
    </div>
  );

  // Reusable per-node IP quality & purity diagnostic card (powered by Cloudflare DoH + ip.sb + ipx.al)
export const NodeIpProbeViewer = ({ showExpr, containerClass }) => (
    <div x-show={showExpr} class={`space-y-2.5 text-xs ${containerClass}`}>
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="flex flex-wrap items-center gap-1.5 min-w-0">
          <i class="fas fa-shield-halved text-cyan-600 dark:text-cyan-400 text-xs"></i>
          <span class="font-semibold text-slate-800 dark:text-slate-100 truncate max-w-[240px]" x-text="(inspectedIpNode && inspectedIpNode.name) || '节点 IP 质量与纯净度'"></span>
          <span
            x-show="inspectedIpReport && inspectedIpReport.host"
            class="px-1.5 py-0.5 rounded text-[10px] font-mono bg-cyan-50 dark:bg-cyan-950/60 text-cyan-700 dark:text-cyan-300 border border-cyan-200/60 dark:border-cyan-800/50"
            x-text="(inspectedIpReport && inspectedIpReport.host) || ''"
          ></span>
          <span
            x-show="inspectedIpReport && inspectedIpReport.cached"
            class="px-1.5 py-0.5 rounded text-[10px] font-mono bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400"
          >5m 缓存</span>
        </div>

        <div class="flex flex-wrap items-center gap-1.5 shrink-0">
          <button
            type="button"
            x-show="!inspectedIpLoading && inspectedIpReport && inspectedIpReport.ip"
            x-on:click="copyProbedIp()"
            class="px-2 py-0.5 rounded-md text-[11px] font-medium bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:text-cyan-600 dark:hover:text-cyan-400 transition-colors flex items-center gap-1"
          >
            <i class="fas fa-copy text-[10px]"></i>
            <span>复制 IP</span>
          </button>
          <button
            type="button"
            x-show="!inspectedIpLoading && inspectedIpNode"
            x-on:click="runNodeIpProbe(inspectedIpNode, true, inspectedIpOrdinal)"
            class="px-2 py-0.5 rounded-md text-[11px] font-medium bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-cyan-600 dark:hover:text-cyan-400 transition-colors flex items-center gap-1"
            title="跳过 5 分钟内存缓存并重新向 ip.sb / ipx.al 发起实时探测"
          >
            <i class="fas fa-arrows-rotate text-[10px]"></i>
            <span>重新探测</span>
          </button>
          <a
            x-show="!inspectedIpLoading && inspectedIpReport && inspectedIpReport.ip"
            x-bind:href="getIpReportExternalUrl(inspectedIpReport, 'ipsb')"
            target="_blank"
            rel="noopener noreferrer"
            class="px-2 py-0.5 rounded-md text-[11px] font-mono bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-cyan-600 dark:hover:text-cyan-400 transition-colors inline-flex items-center gap-1"
          >
            <span>ip.sb</span>
            <i class="fas fa-arrow-up-right-from-square text-[9px]"></i>
          </a>
          <a
            x-show="!inspectedIpLoading && inspectedIpReport && inspectedIpReport.ip"
            x-bind:href="getIpReportExternalUrl(inspectedIpReport, 'ipx')"
            target="_blank"
            rel="noopener noreferrer"
            class="px-2 py-0.5 rounded-md text-[11px] font-mono bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-cyan-600 dark:hover:text-cyan-400 transition-colors inline-flex items-center gap-1"
          >
            <span>ipx.al</span>
            <i class="fas fa-arrow-up-right-from-square text-[9px]"></i>
          </a>
          <button
            type="button"
            x-on:click="closeInspectedIpNode()"
            class="px-2 py-0.5 rounded-md text-[11px] text-slate-500 dark:text-slate-400 hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors"
          >
            收起
          </button>
        </div>
      </div>

      <div x-show="inspectedIpLoading" class="py-3 text-center text-slate-500 dark:text-slate-400 font-mono text-[11px]">
        <i class="fas fa-spinner fa-spin mr-1.5 text-cyan-500"></i>
        <span>正在通过 Cloudflare DoH · ip.sb · ipx.al 联合探查节点 IP 与纯净度…</span>
      </div>

      <div
        x-show="!inspectedIpLoading && inspectedIpError"
        class="px-3 py-2 rounded-lg bg-red-50/80 dark:bg-red-950/40 border border-red-200/70 dark:border-red-900/60 text-red-700 dark:text-red-300 text-xs"
        x-text="inspectedIpError"
      ></div>

      <div x-show="!inspectedIpLoading && !inspectedIpError && inspectedIpReport" class="space-y-2">
        <div class="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <div class="rounded-lg border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-[#0b101b] p-2.5 space-y-1">
            <div class="text-[10px] font-medium text-slate-400 flex items-center justify-between">
              <span>节点连接 IP</span>
              <span class="font-mono" x-text="'IPv' + ((inspectedIpReport && inspectedIpReport.version) || 4)"></span>
            </div>
            <div class="font-mono font-semibold text-slate-900 dark:text-white break-all text-xs" x-text="(inspectedIpReport && inspectedIpReport.ip) || '-'"></div>
            <div
              x-show="inspectedIpReport && inspectedIpReport.isDomain"
              class="text-[10px] font-mono text-slate-500 dark:text-slate-400 truncate"
              x-text="'DoH 解析 · 共 ' + ((inspectedIpReport && inspectedIpReport.resolvedIps && inspectedIpReport.resolvedIps.length) || 1) + ' 个公网记录'"
            ></div>
            <div
              x-show="inspectedIpReport && inspectedIpReport.hostname"
              class="text-[10px] font-mono text-slate-400 truncate"
              x-text="'PTR: ' + ((inspectedIpReport && inspectedIpReport.hostname) || '')"
            ></div>
          </div>

          <div class="rounded-lg border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-[#0b101b] p-2.5 space-y-1">
            <div class="text-[10px] font-medium text-slate-400 flex items-center justify-between">
              <span>归属地 & ASN (ip.sb)</span>
              <span class="font-mono" x-text="(inspectedIpReport && inspectedIpReport.location && inspectedIpReport.location.timezone) || ''"></span>
            </div>
            <div class="font-semibold text-slate-800 dark:text-slate-100 truncate" x-text="formatIpLocationText(inspectedIpReport)"></div>
            <div class="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate" x-text="formatIpAsnText(inspectedIpReport)"></div>
          </div>

          <div class="rounded-lg border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-[#0b101b] p-2.5 space-y-1">
            <div class="text-[10px] font-medium text-slate-400 flex items-center justify-between">
              <span>纯净度 & 线路属性 (ipx.al)</span>
              <span class="font-mono" x-text="(inspectedIpReport && inspectedIpReport.purity && inspectedIpReport.purity.source) || ''"></span>
            </div>
            <div class="flex flex-wrap items-center gap-1.5">
              <span
                x-show="inspectedIpReport && inspectedIpReport.purity && typeof inspectedIpReport.purity.score === 'number'"
                class="px-1.5 py-0.5 rounded text-[11px] font-mono font-semibold border"
                x-bind:class="getIpScoreBadgeClass(inspectedIpReport)"
                x-text="((inspectedIpReport && inspectedIpReport.purity && inspectedIpReport.purity.score) ?? '-') + ' / 100' + ((inspectedIpReport && inspectedIpReport.purity && inspectedIpReport.purity.grade) ? (' · ' + inspectedIpReport.purity.grade) : '')"
              ></span>
              <span
                class="px-1.5 py-0.5 rounded text-[11px] font-medium bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200"
                x-text="(inspectedIpReport && inspectedIpReport.purity && inspectedIpReport.purity.ipTypeLabel) || '未知类型'"
              ></span>
              <span
                x-show="inspectedIpReport && inspectedIpReport.purity && inspectedIpReport.purity.nativeLabel"
                class="px-1.5 py-0.5 rounded text-[10px] font-medium border"
                x-bind:class="(inspectedIpReport && inspectedIpReport.purity && inspectedIpReport.purity.nativeVerdict === 'native')
                  ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200/70 dark:border-emerald-800/60'
                  : 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border-amber-200/70 dark:border-amber-800/60'"
                x-text="(inspectedIpReport && inspectedIpReport.purity && inspectedIpReport.purity.nativeLabel) || ''"
              ></span>
            </div>
            <div
              x-show="inspectedIpReport && inspectedIpReport.purity && (inspectedIpReport.purity.regCountry || inspectedIpReport.purity.useCountry)"
              class="text-[10px] font-mono text-slate-500 dark:text-slate-400"
              x-text="'注册国 ' + ((inspectedIpReport && inspectedIpReport.purity && inspectedIpReport.purity.regCountry) || '-') + ' · 使用国 ' + ((inspectedIpReport && inspectedIpReport.purity && inspectedIpReport.purity.useCountry) || '-')"
            ></div>
          </div>
        </div>

        <div class="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-white/90 dark:bg-[#0b101b]/90 border border-slate-200/70 dark:border-slate-800/80">
          <div class="flex flex-wrap items-center gap-1.5">
            <span
              x-show="inspectedIpReport && inspectedIpReport.purity && typeof inspectedIpReport.purity.dnsblTotal === 'number' && inspectedIpReport.purity.dnsblTotal > 0"
              class="px-2 py-0.5 rounded text-[11px] font-mono border"
              x-bind:class="((inspectedIpReport && inspectedIpReport.purity && inspectedIpReport.purity.dnsblHits) || 0) === 0
                ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200/70 dark:border-emerald-800/60'
                : 'bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border-amber-200/70 dark:border-amber-800/60'"
              x-text="'DNSBL 黑名单 ' + ((inspectedIpReport && inspectedIpReport.purity && inspectedIpReport.purity.dnsblHits) || 0) + '/' + ((inspectedIpReport && inspectedIpReport.purity && inspectedIpReport.purity.dnsblTotal) || 0)"
            ></span>
            <span
              x-show="inspectedIpReport && inspectedIpReport.purity && typeof inspectedIpReport.purity.humanPct === 'number'"
              class="px-2 py-0.5 rounded text-[11px] font-mono bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
              x-text="'真人流量占比 ' + ((inspectedIpReport && inspectedIpReport.purity && inspectedIpReport.purity.humanPct) ?? 0) + '%'"
            ></span>
            <span
              x-show="inspectedIpReport && inspectedIpReport.purity && inspectedIpReport.purity.available && getIpRiskSignals(inspectedIpReport).length === 0"
              class="px-2 py-0.5 rounded text-[11px] bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200/70 dark:border-emerald-800/60"
            >未检出伪家宽或风险扣分项</span>
            <template x-for="(sig, sigIdx) in getIpDisplaySignals(inspectedIpReport)" x-bind:key="sigIdx">
              <span
                class="px-2 py-0.5 rounded text-[11px] border"
                x-bind:class="sig.isRisk
                  ? 'bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border-amber-200/70 dark:border-amber-800/60'
                  : 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200/70 dark:border-emerald-800/60'"
                x-text="sig.label + (sig.pts ? (' (' + (sig.pts > 0 ? '+' : '') + sig.pts + ')') : '')"
              ></span>
            </template>
          </div>
          <span class="text-[10px] text-slate-400">注：探测目标为节点连接地址；中转/CDN 节点若实际落地出口不同，请结合客户端连通后实测</span>
        </div>
      </div>
    </div>
  );
