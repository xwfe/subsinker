/** @jsxRuntime automatic */
/** @jsxImportSource hono/jsx */
import yaml from 'js-yaml';
import { APP_NAME, APP_SUBTITLE } from '../constants.js';
import { CLASH_CONFIG, PREDEFINED_RULE_SETS, SING_BOX_CONFIG, SURGE_CONFIG, UNIFIED_RULES } from '../config/index.js';
import { CustomRules } from './CustomRules.jsx';
import { TextareaWithActions } from './TextareaWithActions.jsx';
import { ValidatedTextarea } from './ValidatedTextarea.jsx';
import { formLogicFn } from './formLogic.js';

const SCHEME_SEP = ':' + '//';

const LINK_FIELDS = [
  { key: 'auto', customTitle: '自适应一链多端（按客户端 UA 自动输出 Clash / Sing-Box / Surge / Loon / QuanX / Surfboard / URI）', customTitleEn: 'Adaptive Universal (Auto UA)', badge: 'AUTO', accent: 'text-cyan-700 dark:text-cyan-300 bg-cyan-50 dark:bg-cyan-950/60 border-cyan-200/70 dark:border-cyan-800/60', clientScheme: '' },
  { key: 'clash', labelKey: 'clashLink', badge: 'YAML', accent: 'text-primary-600 dark:text-primary-400 bg-primary-50 dark:bg-primary-950/60 border-primary-200/70 dark:border-primary-800/60', clientScheme: 'clash://install-config?url=' },
  { key: 'singbox', labelKey: 'singboxLink', badge: 'JSON', accent: 'text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200/70 dark:border-emerald-800/60', clientScheme: 'sing-box://import-remote-profile?url=' },
  { key: 'surge', labelKey: 'surgeLink', badge: 'CONF', accent: 'text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/60 border-indigo-200/70 dark:border-indigo-800/60', clientScheme: 'surge:///install-config?url=' },
  { key: 'xray', labelKey: 'xrayLink', badge: 'BASE64', accent: 'text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/60 border-amber-200/70 dark:border-amber-800/60', clientScheme: '' }
];

const EXTENDED_LINK_FIELDS = [
  { key: 'loon', customTitle: 'Loon 订阅（iOS 专用 INI 配置，自动过滤 VLESS / WG / AnyTLS）', customTitleEn: 'Loon Subscription (iOS INI)', badge: 'LOON', accent: 'text-sky-700 dark:text-sky-300 bg-sky-50 dark:bg-sky-950/60 border-sky-200/70 dark:border-sky-800/60', clientScheme: 'loon' + SCHEME_SEP + 'import?nodelist=' },
  { key: 'quanx', customTitle: 'Quantumult X 订阅（iOS 重写端 CONF 配置，自动过滤不支持协议）', customTitleEn: 'Quantumult X Subscription (iOS CONF)', badge: 'QUANX', accent: 'text-violet-700 dark:text-violet-300 bg-violet-50 dark:bg-violet-950/60 border-violet-200/70 dark:border-violet-800/60', clientScheme: '' },
  { key: 'surfboard', customTitle: 'Surfboard 订阅（Android Surge 兼容配置，自动过滤 VLESS / TUIC / Reality）', customTitleEn: 'Surfboard Subscription (Android CONF)', badge: 'SURFBOARD', accent: 'text-teal-700 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/60 border-teal-200/70 dark:border-teal-800/60', clientScheme: '' },
  { key: 'clashLegacy', customTitle: 'Clash Legacy / Premium 兼容订阅（旧内核自动剔除 VLESS / Hy2 / TUIC / Reality 并回退 YAML 规则集）', customTitleEn: 'Clash Legacy / Premium Compatible', badge: 'LEGACY', accent: 'text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/60 border-rose-200/70 dark:border-rose-800/60', clientScheme: 'clash' + SCHEME_SEP + 'install-config?url=' }
];

const SUPPORTED_PROTOCOL_TAGS = [
  'HTTPS 订阅', 'VLESS', 'VMess', 'Hysteria2', 'Trojan',
  'SS / SSR', 'TUIC', 'AnyTLS', 'SOCKS5 / HTTP', 'WireGuard',
  'YAML / JSON / Surge / Loon / QuanX', '// # ; /* */ 注释'
];

export const Form = (props) => {
  const { t, lang, appName, subtitle, initialWorkspace = 'hub' } = props;
  const isEn = lang === 'en-US';
  const resolvedAppName = appName || APP_NAME;
  const resolvedSubtitle = subtitle || APP_SUBTITLE[lang] || APP_SUBTITLE['zh-CN'];

  // Reusable per-node multi-format source viewer (NOTE: zero x-cloak so it works safely inside x-for templates!)
  const renderNodeSourceViewer = (showExpr, containerClass) => (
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

        <div class="flex items-center gap-1.5 shrink-0">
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
  const renderNodeIpProbeViewer = (showExpr, containerClass) => (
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

  const defaultBaseConfigs = {
    singbox: JSON.stringify(SING_BOX_CONFIG, null, 2),
    clash: yaml.dump(CLASH_CONFIG, { noRefs: true, lineWidth: -1 }).trim(),
    surge: JSON.stringify(SURGE_CONFIG, null, 2)
  };

  const scriptContent = `
    window.APP_TRANSLATIONS = ${JSON.stringify(translations)};
    window.PREDEFINED_RULE_SETS = ${JSON.stringify(PREDEFINED_RULE_SETS)};
    window.DEFAULT_BASE_CONFIGS = ${JSON.stringify(defaultBaseConfigs)};
    window.APP_LANG = ${JSON.stringify(lang || 'zh-CN')};
    window.INITIAL_WORKSPACE = ${JSON.stringify(initialWorkspace || 'hub')};
    if (typeof __name === 'undefined') { var __name = function(fn) { return fn; }; }
    (${formLogicFn.toString()})();
  `;

  return (
    <div x-data="formData()" x-init="init()" class="space-y-4">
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

      {/* Compact Workbench Header + Node Health Check Utility (Aggregator Workspace) */}
      <header x-show="activeWorkspace === 'hub'" class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-1">
        <div class="min-w-0">
          <div class="flex flex-wrap items-center gap-2 mb-1.5">
            <div class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold tracking-wide bg-primary-50/80 dark:bg-primary-950/60 text-primary-700 dark:text-primary-300 border border-primary-200/60 dark:border-primary-800/50">
              <span class="w-1.5 h-1.5 rounded-full bg-primary-500"></span>
              <span>{isEn ? 'Multi-Protocol Subscription Hub' : '多协议异构订阅聚合中心'}</span>
            </div>
            <div class="hidden md:flex items-center gap-1 text-[11px] text-slate-400 dark:text-slate-500 font-mono">
              <span class="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300">Clash</span>
              <span class="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300">Sing-Box</span>
              <span class="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300">Surge</span>
              <span class="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300">Loon</span>
              <span class="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300">QuanX</span>
              <span class="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300">Surfboard</span>
            </div>
          </div>
          <div class="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
            <h1 class="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
              {resolvedAppName}
            </h1>
            <p class="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
              {resolvedSubtitle}
            </p>
          </div>
        </div>

        {/* Workbench Header Utility: Node Health Check + Quick Offline Converter Jump */}
        <div class="flex items-center gap-2 shrink-0">
          <button
            type="button"
            x-on:click="(previewData?.nodeCount && !previewData?.isScopedPreview) ? importFromAggregatorToConverter() : switchWorkspace('converter')"
            class="px-3 py-2 rounded-xl border border-slate-200/90 dark:border-slate-700/80 bg-white dark:bg-[#111726] text-slate-600 dark:text-slate-300 hover:text-primary-600 dark:hover:text-primary-400 hover:border-primary-300 dark:hover:border-primary-700 text-xs font-medium transition-colors hidden sm:flex items-center gap-1.5 shadow-2xs"
            title="切换至 100% 纯浏览器离线双向格式互转工作台（已有全量体检缓存时自动零请求带入节点）"
          >
            <i class="fas fa-right-left text-[11px] text-primary-500"></i>
            <span>{isEn ? 'Offline Converter' : '离线互转'}</span>
          </button>
          <button
            id="header-node-check-btn"
            type="button"
            x-on:click="runNodeHealthCheck()"
            x-bind:disabled="isInputLocked()"
            class="px-3.5 py-2 rounded-xl border text-xs font-semibold transition-colors flex items-center gap-2 shadow-2xs disabled:opacity-60"
            x-bind:class="previewData
              ? 'border-emerald-300 dark:border-emerald-700/80 text-emerald-800 dark:text-emerald-300 bg-emerald-50/90 dark:bg-emerald-950/50 hover:bg-emerald-100/80'
              : 'bg-white dark:bg-[#111726] text-slate-700 dark:text-slate-200 border-slate-200/90 dark:border-slate-700/80 hover:bg-slate-50 dark:hover:bg-slate-800/70'"
            title={isEn ? 'Inspect sources, check node health, and probe via local Clash' : '检查全部输入源节点情况、查看源码详情或通过本机 Clash 测活'}
          >
            <i class="fas text-xs" x-bind:class="isInputLocked() ? 'fa-spinner fa-spin' : 'fa-heart-pulse text-emerald-500'"></i>
            <span x-text={`previewLoading ? '${t('previewingNodes')}' : '${t('previewNodes')}'`}>{t('previewNodes')}</span>
            <span
              x-cloak
              x-show="previewData"
              class="px-1.5 py-0.5 rounded-full text-[10px] font-mono tabular-nums bg-white/90 dark:bg-slate-900 text-slate-700 dark:text-slate-200"
              x-text="(previewData?.nodeCount || 0) + ' 节点'"
            ></span>
            <span
              x-cloak
              x-show="getRemovableProblemSources().length > 0"
              class="px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-red-100 dark:bg-red-950/90 text-red-600 dark:text-red-400"
              x-text="getRemovableProblemSources().length + ' 异常'"
            ></span>
          </button>
        </div>
      </header>

      {/* Prominent Active Operation History Restoration Banner */}
      <div
        x-cloak
        x-show="activeSnapshot && activeWorkspace !== 'converter'"
        role="status"
        x-transition:enter="transition ease-out duration-200"
        x-transition:enter-start="opacity-0 -translate-y-1"
        x-transition:enter-end="opacity-100 translate-y-0"
        class="rounded-2xl border-2 border-amber-400/90 dark:border-amber-500/80 bg-gradient-to-r from-amber-50 via-orange-50/80 to-amber-50 dark:from-amber-950/75 dark:via-orange-950/60 dark:to-amber-950/75 px-4 py-3 shadow-sm"
      >
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div class="flex items-start gap-3 min-w-0">
            <span class="w-8 h-8 rounded-xl bg-amber-500 text-white flex items-center justify-center shrink-0 shadow-xs mt-0.5">
              <i class="fas fa-clock-rotate-left text-xs"></i>
            </span>
            <div class="min-w-0 space-y-1">
              <div class="flex flex-wrap items-center gap-2">
                <span class="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-500 text-white tracking-wide">
                  <span class="w-1.5 h-1.5 rounded-full bg-white animate-pulse"></span>
                  <span>当前为历史还原</span>
                </span>
                <span
                  class="px-2 py-0.5 rounded-md text-[11px] font-medium border"
                  x-bind:class="activeSnapshot?.scope === 'synced' ? 'bg-emerald-50 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/70' : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'"
                  x-text="activeSnapshot?.scope === 'synced' ? '云端同步 · 订阅历史' : (activeSnapshot?.kind === 'convert' ? '本机 · 订阅历史' : '本机 · 体检历史')"
                ></span>
                <span
                  x-show="activeSnapshot?.dirty"
                  class="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-rose-100 dark:bg-rose-950/80 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800/70"
                >
                  已在此历史记录基础上修改
                </span>
              </div>
              <p class="text-xs text-amber-950 dark:text-amber-100 font-medium flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <span class="font-mono tabular-nums" x-text="activeSnapshot ? formatSnapshotDateTime(activeSnapshot.createdAt) : ''"></span>
                <span x-show="activeSnapshot?.summary" class="opacity-80" x-text="'· ' + (activeSnapshot?.summary || '')"></span>
                <span x-show="activeSnapshot?.shortened && activeSnapshot?.shortCode" class="font-mono text-[11px] px-1.5 py-0.5 rounded bg-amber-200/70 dark:bg-amber-900/70 text-amber-900 dark:text-amber-200" x-text="'短码: ' + (activeSnapshot?.shortCode || '')"></span>
              </p>
            </div>
          </div>
          <div class="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              x-on:click="adoptSnapshotForEditing()"
              class="px-3 py-1.5 rounded-lg text-xs font-semibold bg-amber-600 hover:bg-amber-500 text-white transition-colors"
            >
              采用此记录继续编辑
            </button>
            <button
              type="button"
              x-on:click="snapshotDrawerOpen = true; loadSyncedSnapshots()"
              class="px-3 py-1.5 rounded-lg text-xs font-medium bg-amber-100/90 dark:bg-amber-900/60 text-amber-900 dark:text-amber-100 border border-amber-300/80 dark:border-amber-700/70 hover:bg-amber-200/80 transition-colors"
            >
              切换历史
            </button>
            <button
              type="button"
              x-on:click="exitSnapshotMode()"
              class="px-3 py-1.5 rounded-lg text-xs font-semibold bg-white dark:bg-slate-900 text-amber-800 dark:text-amber-200 border border-amber-300 dark:border-amber-700 hover:bg-amber-100/70 dark:hover:bg-amber-900/50 transition-colors"
            >
              退出还原
            </button>
          </div>
        </div>
      </div>

      <form novalidate x-show="activeWorkspace === 'hub' || activeWorkspace === 'rules'" {...{'x-on:submit.prevent': 'handleFormSubmit()'}} class="space-y-4">
        {/* Zone 1: Primary Workbench Card (18-Line Input Editor + Mode Switch + Persistent Bottom Node Health Check Panel) */}
        <section
          id="primary-workbench-card"
          x-show="activeWorkspace === 'hub'"
          class="bg-white/95 dark:bg-[#111726]/95 rounded-2xl border shadow-[0_1px_3px_rgba(15,23,42,0.03)] p-4 sm:p-5 transition-all"
          x-bind:class="activeSnapshot ? 'ring-2 ring-amber-400/70 dark:ring-amber-500/60 border-amber-300 dark:border-amber-700/80' : 'border-slate-200/80 dark:border-slate-800/90'"
        >
          <TextareaWithActions
            id="input"
            name="input"
            rows={18}
            label={t('shareUrls')}
            variant="mono"
            cmMode="mixed"
            cmSourceProbe={true}
            lockWhenExpr="isInputLocked()"
            lockLabelExpr="getInputLockMessage()"
            textareaClass="h-[402px] min-h-[402px]"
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
                label: isEn ? 'Line Comment' : '单行注释',
                hideLabelOnMobile: true,
                title: isEn ? 'Toggle single-line comment (Cmd+/ or Ctrl+/)' : '切换选中行单行注释（快捷键 ⌘/ 或 Ctrl+/）',
                className:
                  'px-2.5 py-1 text-xs font-medium bg-slate-100/90 dark:bg-slate-800 text-slate-600 dark:text-slate-300 rounded-lg hover:bg-slate-200/80 dark:hover:bg-slate-700 transition-colors flex items-center gap-1.5',
                attrs: {
                  'x-on:click': "toggleLineComment('input', 'input')"
                }
              },
              {
                key: 'block-comment',
                icon: 'fas fa-code text-[10px]',
                label: isEn ? 'Block /* */' : '多行注释',
                hideLabelOnMobile: true,
                title: isEn ? 'Toggle /* ... */ block comment (Shift+Alt+A)' : '切换 /* ... */ 多行块注释（快捷键 Shift+Alt+A 或 ⌘⇧/）',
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
                  'x-on:click': "if (!isInputLocked()) navigator.clipboard.readText().then(text => { if (!isInputLocked()) input = text; }).catch(() => {})"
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
                  'x-on:click': "if (!isInputLocked()) input = ''",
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

          {/* Mode Selector Bar (`clashMode = 'inline'` default first vs `'custom'`) */}
          <div class="mt-3.5 pt-3.5 border-t border-slate-200/70 dark:border-slate-800/80 space-y-2.5">
            <div class="flex flex-col sm:flex-row sm:items-center gap-2.5 min-w-0">
              <label for="clash-mode" class="sr-only">订阅聚合模式</label>
              <select id="clash-mode" x-model="clashMode" class="sr-only" aria-label="Clash 配置模式">
                <option value="inline">纯净节点池（覆写适用）</option>
                <option value="custom">自定义（4 端通用与分流定制）</option>
              </select>

              <div class="inline-flex bg-slate-100 dark:bg-slate-800/90 rounded-xl p-1 border border-slate-200/70 dark:border-slate-700/70 shrink-0 self-start">
                <button
                  type="button"
                  x-on:click="clashMode = 'inline'"
                  x-bind:class="clashMode === 'inline'
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs font-semibold'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 font-medium'"
                  class="px-3 py-1.5 rounded-lg text-xs transition-all flex items-center gap-1.5"
                  title="全量展开多源订阅与手工节点，剥离上游 DNS/TUN/冗余组污染，适合本地覆写链"
                >
                  <span>纯净节点池</span>
                  <span class="text-[10px] font-mono px-1.5 py-0.2 rounded bg-slate-200/80 dark:bg-slate-800 text-slate-600 dark:text-slate-300">覆写适用</span>
                </button>
                <button
                  type="button"
                  x-on:click="clashMode = 'custom'"
                  x-bind:class="clashMode === 'custom'
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs font-semibold'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 font-medium'"
                  class="px-3 py-1.5 rounded-lg text-xs transition-all flex items-center gap-1.5"
                  title="生成 Clash、Sing-Box、Surge 与 Xray 4 端通用订阅，按需套用下方过滤与分流配置"
                >
                  <span>{isEn ? 'Custom' : '自定义'}</span>
                  <span class="text-[10px] font-mono px-1.5 py-0.2 rounded bg-primary-50 dark:bg-primary-950/60 text-primary-600 dark:text-primary-300">4 端</span>
                </button>
              </div>

              <p class="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                <span x-show="clashMode === 'inline'">纯净展开全部节点并保持原名溯源，剥离上游污染，分流与网络参数交由本地覆写脚本接管。</span>
                <span x-cloak x-show="clashMode === 'custom'">输出 Clash / Sing-Box / Surge / Xray 四端订阅；启用下方配置即自动套用，未修改则按最优默认规则生成。</span>
              </p>
            </div>

            <div
              x-cloak
              x-show="validationMessage"
              role="status"
              class="px-3 py-2 rounded-xl bg-amber-50/90 dark:bg-amber-950/40 border border-amber-200/80 dark:border-amber-800/60 text-xs text-amber-800 dark:text-amber-300 flex items-start gap-2"
            >
              <i class="fas fa-info-circle mt-0.5 text-amber-500"></i>
              <span x-text="validationMessage"></span>
            </div>
          </div>

          {/* Node Health Check Results Panel — Directly at the Bottom of #primary-workbench-card, Persistent Until Explicitly Collapsed */}
          <div
            id="node-preview-panel"
            x-cloak
            x-show="previewData"
            class="mt-4 pt-4 border-t border-slate-200/80 dark:border-slate-800/90 space-y-4"
          >
            <div class="flex flex-wrap items-center justify-between gap-3">
              <div class="flex items-center gap-2.5">
                <span class="w-7 h-7 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 border border-emerald-200/60 dark:border-emerald-800/60 flex items-center justify-center shrink-0">
                  <i class="fas fa-heart-pulse text-xs"></i>
                </span>
                <div>
                  <h3 class="text-sm font-semibold text-slate-900 dark:text-white flex flex-wrap items-center gap-2">
                    <span>节点体检与源健康诊断</span>
                    <span class="px-2 py-0.5 rounded-full text-xs font-mono tabular-nums bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200" x-text="(previewData?.nodeCount || 0) + ' 个有效节点'"></span>
                    <span
                      x-show="previewData?.isScopedPreview"
                      class="px-2 py-0.5 rounded-full text-[11px] font-medium bg-emerald-50 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-800/60 inline-flex items-center gap-1"
                    >
                      <i class="fas fa-crosshairs text-[10px]"></i>
                      <span x-text="'单源体检: ' + (previewData?.scopedLabel || '当前行')"></span>
                    </span>
                    <button
                      type="button"
                      x-show="previewData?.isScopedPreview"
                      x-on:click="runNodeHealthCheck()"
                      x-bind:disabled="isInputLocked()"
                      class="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-white dark:bg-slate-800 text-primary-600 dark:text-primary-400 border border-primary-200/80 dark:border-primary-800/60 hover:bg-primary-50 dark:hover:bg-primary-950/50 transition-colors inline-flex items-center gap-1 disabled:opacity-50"
                      title="扩展体检范围至输入区中的全部订阅与节点"
                    >
                      <i class="fas fa-layer-group text-[10px]"></i>
                      <span>体检全部输入源</span>
                    </button>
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
                      class="px-2 py-0.5 rounded-full text-xs font-medium bg-red-50 dark:bg-red-950/60 text-red-600 dark:text-red-400 border border-red-200/70 dark:border-red-800/60"
                      x-text="getRemovableProblemSources().length + ' 个异常源可清理'"
                    ></span>
                    <button
                      type="button"
                      x-show="previewStale"
                      x-on:click="runNodeHealthCheck()"
                      x-bind:disabled="isInputLocked()"
                      class="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-100 dark:bg-amber-950/80 text-amber-800 dark:text-amber-300 border border-amber-300/80 dark:border-amber-700/70 hover:bg-amber-200/80 transition-colors inline-flex items-center gap-1 disabled:opacity-50"
                      title="输入或过滤项已修改，点击重新体检刷新结果"
                    >
                      <i class="fas fa-arrows-rotate text-[10px]" x-bind:class="isInputLocked() ? 'fa-spin' : ''"></i>
                      <span>输入已变更 · 重新体检</span>
                    </button>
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

                {/* Unified "本机 Clash 测活" Button (Merges Local Kernel Connection, Hot-Reload & Live Node Probing) */}
                <button
                  type="button"
                  x-show="previewData?.nodes?.length > 0"
                  x-on:click="previewClashConfigOpen = !previewClashConfigOpen"
                  x-bind:class="previewClashConfigOpen
                    ? 'bg-primary-600 text-white border-primary-600'
                    : 'bg-primary-50 dark:bg-primary-950/60 text-primary-700 dark:text-primary-300 border-primary-200/70 dark:border-primary-800/60 hover:bg-primary-100'"
                  class="px-3 py-1 rounded-lg text-xs font-semibold border transition-colors flex items-center gap-1.5"
                  title="展开本机 Clash / Mihomo 内核连接、直推热加载与节点真实延迟测活"
                >
                  <span
                    class="w-1.5 h-1.5 rounded-full"
                    x-bind:class="localClashConnected ? (previewClashConfigOpen ? 'bg-white' : 'bg-emerald-500') : (previewClashConfigOpen ? 'bg-primary-200' : 'bg-slate-400')"
                  ></span>
                  <i class="fas text-[10px]" x-bind:class="localClashProbing ? 'fa-spinner fa-spin' : 'fa-heart-pulse'"></i>
                  <span x-text="localClashProbing ? '本机测活中…' : '本机 Clash 测活'"></span>
                </button>

                {/* Expand / Collapse Merged Node List Button */}
                <button
                  id="toggle-preview-nodes-btn"
                  type="button"
                  x-show="(previewData?.nodes?.length || 0) > 0"
                  x-on:click="togglePreviewNodesTable()"
                  class="px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors flex items-center gap-1.5"
                  x-bind:class="showPreviewNodesTable
                    ? 'bg-slate-800 text-white border-slate-800 dark:bg-slate-200 dark:text-slate-900 dark:border-slate-200'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200/80 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-700'"
                >
                  <span x-text="showPreviewNodesTable ? '收起节点清单' : ('节点清单 (' + (previewData?.nodes?.length || 0) + ')')"></span>
                  <i class="fas fa-chevron-down text-[10px] transition-transform duration-150" x-bind:class="showPreviewNodesTable ? 'rotate-180' : ''"></i>
                </button>

                {/* Explicit Collapse Button — Panel Stays Visible Until User Clicks This */}
                <button
                  id="collapse-preview-btn"
                  type="button"
                  x-on:click="collapsePreviewPanel()"
                  class="px-2.5 py-1 rounded-lg text-xs text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors flex items-center gap-1"
                  title="主动收起节点体检面板"
                >
                  <i class="fas fa-times text-[10px]"></i>
                  <span>收起</span>
                </button>
              </div>
            </div>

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

            {/* Per-Source Health & Click-to-Inspect Breakdown (Nodes + Per-Source Policy + Raw Source Code) */}
            <div x-show="(previewData?.sources?.length || 0) > 0" class="space-y-2">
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
                      class="px-3.5 py-3 border-t border-slate-200/70 dark:border-slate-800/80 bg-white/90 dark:bg-[#0b101b]/90 space-y-3 text-xs"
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

                        <div x-show="getSourceNodes(src).length > 0" class="max-h-52 overflow-y-auto thin-scroll border border-slate-200/70 dark:border-slate-800 rounded-lg">
                          <table class="w-full text-left border-collapse text-xs">
                            <thead class="bg-slate-50 dark:bg-slate-900/90 text-slate-500 dark:text-slate-400 sticky top-0">
                              <tr>
                                <th class="py-1.5 px-2.5 font-medium">#</th>
                                <th class="py-1.5 px-2.5 font-medium">节点名称</th>
                                <th class="py-1.5 px-2.5 font-medium">协议 / 安全</th>
                                <th class="py-1.5 px-2.5 font-medium">地区</th>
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
                                    : 'hover:bg-slate-50/80 dark:hover:bg-slate-800/40'"
                                >
                                  <td class="py-1.5 px-2.5 text-slate-400 tabular-nums" x-text="sIdx + 1"></td>
                                  <td class="py-1.5 px-2.5 font-sans font-medium text-slate-800 dark:text-slate-200 max-w-[220px]">
                                    <div class="flex items-center gap-1.5">
                                      <i
                                        class="fas fa-code text-[10px] shrink-0 transition-colors"
                                        x-bind:class="isInspectedNode(sNode, 'source', sIdx) ? 'text-primary-600 dark:text-primary-400' : 'text-slate-300 dark:text-slate-600'"
                                      ></i>
                                      <span class="truncate" x-text="sNode.name"></span>
                                      <span
                                        x-show="sNode.dialerProxy"
                                        class="shrink-0 px-1.5 py-0.2 rounded text-[10px] font-mono bg-fuchsia-50 dark:bg-fuchsia-950/70 text-fuchsia-700 dark:text-fuchsia-300 border border-fuchsia-200/60 dark:border-fuchsia-800/50"
                                        x-bind:title="'链式前置代理: ' + (sNode.dialerProxy || '')"
                                        x-text="'⛓ ' + (sNode.dialerProxy || '')"
                                      ></span>
                                      <span
                                        x-show="sNode.unsupportedClients && sNode.unsupportedClients.length > 0"
                                        class="shrink-0 px-1.5 py-0.2 rounded text-[10px] bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400"
                                        x-bind:title="'导出到以下客户端时将自动安全跳过: ' + ((sNode.unsupportedClients || []).join(', '))"
                                      >部分端兼容</span>
                                      <span x-show="sNode.isInfoHint" class="shrink-0 px-1.5 py-0.2 rounded text-[10px] bg-amber-100 dark:bg-amber-950/70 text-amber-700 dark:text-amber-300">提示占位</span>
                                      <span
                                        x-show="typeof nodeDelayMap[sNode.name] === 'number' && nodeDelayMap[sNode.name] > 0"
                                        class="shrink-0 px-1.5 py-0.2 rounded text-[10px] font-mono bg-emerald-50 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300"
                                        x-text="nodeDelayMap[sNode.name] + 'ms'"
                                      ></span>
                                      <span
                                        x-show="nodeDelayMap[sNode.name] === -1"
                                        class="shrink-0 px-1.5 py-0.2 rounded text-[10px] font-mono bg-red-100 dark:bg-red-950/70 text-red-700 dark:text-red-300"
                                      >超时</span>
                                      <span
                                        x-show="!sNode.isInfoHint && Boolean(getNodeIpBadgeText(sNode, sIdx))"
                                        class="shrink-0 px-1.5 py-0.2 rounded text-[10px] font-mono border"
                                        x-bind:class="getNodeIpBadgeClass(sNode, sIdx)"
                                        x-text="getNodeIpBadgeText(sNode, sIdx)"
                                      ></span>
                                    </div>
                                  </td>
                                  <td class="py-1.5 px-2.5 text-[11px] text-slate-600 dark:text-slate-300">
                                    <span class="px-1.5 py-0.2 rounded bg-slate-100 dark:bg-slate-800" x-text="sNode.protocol"></span>
                                    <span class="ml-1 text-[10px] text-slate-400" x-text="(sNode.transport || 'TCP') + (sNode.security && sNode.security !== 'NONE' ? (' · ' + sNode.security) : '')"></span>
                                  </td>
                                  <td class="py-1.5 px-2.5 text-slate-600 dark:text-slate-400" x-text="sNode.region"></td>
                                  <td class="py-1.5 px-2.5 text-right font-sans">
                                    <div class="inline-flex items-center justify-end gap-1">
                                      <button
                                        type="button"
                                        x-show="!sNode.isInfoHint"
                                        {...{ 'x-on:click.stop': "toggleProbeNodeIp(sNode, 'source', sIdx)" }}
                                        class="px-2 py-0.5 rounded text-[11px] transition-colors inline-flex items-center gap-1"
                                        x-bind:class="isInspectedIpNode(sNode, 'source', sIdx)
                                          ? 'bg-cyan-600 text-white font-medium'
                                          : 'text-cyan-700 dark:text-cyan-400 hover:bg-cyan-50 dark:hover:bg-cyan-950/50'"
                                        title="通过 ip.sb 与 ipx.al 探查该节点 IP、ASN 与纯净度评分"
                                      >
                                        <i class="fas text-[10px]" x-bind:class="isNodeIpProbing(sNode, sIdx) ? 'fa-spinner fa-spin' : 'fa-shield-halved'"></i>
                                        <span x-text="isInspectedIpNode(sNode, 'source', sIdx) ? '收起IP' : 'IP 质量'"></span>
                                      </button>
                                      <button
                                        type="button"
                                        {...{ 'x-on:click.stop': 'openSingleNodeQrModal(sNode, sIdx)' }}
                                        class="px-2 py-0.5 rounded text-[11px] text-slate-600 dark:text-slate-300 hover:text-primary-600 dark:hover:text-primary-400 hover:bg-primary-50 dark:hover:bg-primary-950/50 transition-colors inline-flex items-center gap-1"
                                        title="生成该单节点分享二维码（纯本地离线生成，零云端请求）"
                                      >
                                        <i class="fas fa-qrcode text-[10px]"></i>
                                        <span>二维码</span>
                                      </button>
                                      <button
                                        type="button"
                                        {...{ 'x-on:click.stop': "toggleInspectNode(sNode, 'source', sIdx)" }}
                                        class="px-2 py-0.5 rounded text-[11px] transition-colors"
                                        x-bind:class="isInspectedNode(sNode, 'source', sIdx)
                                          ? 'bg-primary-600 text-white font-medium'
                                          : 'text-primary-600 dark:text-primary-400 hover:bg-primary-50 dark:hover:bg-primary-950/50'"
                                        x-text="isInspectedNode(sNode, 'source', sIdx) ? '收起源码' : '源码'"
                                      ></button>
                                      <button
                                        type="button"
                                        x-show="sNode.removableSingle"
                                        {...{ 'x-on:click.stop': 'removeSingleNode(sNode)' }}
                                        class="px-2 py-0.5 rounded text-[11px] text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50"
                                      >
                                        移除该行
                                      </button>
                                      <button
                                        type="button"
                                        x-show="!sNode.removableSingle"
                                        {...{ 'x-on:click.stop': 'excludeSingleNode(sNode)' }}
                                        class="px-2 py-0.5 rounded text-[11px] text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50"
                                      >
                                        屏蔽节点
                                      </button>
                                    </div>
                                  </td>
                                </tr>
                              </template>
                            </tbody>
                          </table>
                        </div>

                        {renderNodeSourceViewer(
                          "inspectedNodeContext === 'source' && inspectedNodeSourceIndex === src.index && Boolean(inspectedNodeKey)",
                          'rounded-xl border border-primary-200/80 dark:border-primary-800/70 p-3 bg-slate-50/80 dark:bg-[#070b12]'
                        )}
                        {renderNodeIpProbeViewer(
                          "inspectedIpContext === 'source' && inspectedIpSourceIndex === src.index && Boolean(inspectedIpKey)",
                          'rounded-xl border border-cyan-200/80 dark:border-cyan-800/70 p-3 bg-slate-50/80 dark:bg-[#070b12]'
                        )}
                      </div>

                      {/* Section 2: Per-Source Independent Policy Editor (Scoped strictly to this source) */}
                      <div class="pt-2.5 border-t border-slate-200/70 dark:border-slate-800/80 space-y-2.5">
                        <div class="flex flex-wrap items-center justify-between gap-2">
                          <div class="flex flex-wrap items-center gap-2">
                            <span class="font-semibold text-slate-800 dark:text-slate-200">单源独立策略</span>
                            <span class="px-1.5 py-0.5 rounded text-[10px] font-medium bg-primary-50 dark:bg-primary-950/60 text-primary-700 dark:text-primary-300 border border-primary-200/60 dark:border-primary-800/50">
                              仅作用于此源，不影响其他输入源
                            </span>
                            <span
                              x-show="src.kind === 'remote' && src.effectiveUa"
                              class="font-mono text-[10px] text-slate-500 dark:text-slate-400"
                              x-text="'当前生效 UA: ' + src.effectiveUa"
                            ></span>
                          </div>
                          <span class="text-[11px] text-slate-400 dark:text-slate-500">
                            写回注释指令 <code class="font-mono"># @ua=...</code> 随固定短链无状态保存
                          </span>
                        </div>

                        {/* Remote-only UA preset chips & input */}
                        <div x-show="src.kind === 'remote'" class="space-y-1.5">
                          <div class="flex flex-wrap items-center gap-1.5">
                            <span class="text-[11px] text-slate-500 dark:text-slate-400 mr-1">单源拉取头 (@ua):</span>
                            {[
                              { label: '跟随全局', val: '' },
                              { label: 'clash.meta', val: 'clash.meta' },
                              { label: 'mihomo/1.19.3', val: 'mihomo/1.19.3' },
                              { label: 'ClashParty/1.7.0', val: 'ClashParty/1.7.0' },
                              { label: 'clash-verge/v2.2.3', val: 'clash-verge/v2.2.3' },
                              { label: '智能轮换', val: 'auto-retry' },
                              { label: 'v2rayN/7.9', val: 'v2rayN/7.9' }
                            ].map((preset) => (
                              <button
                                type="button"
                                key={preset.label}
                                x-on:click={`sourcePolicyDraft.ua = '${preset.val}'`}
                                x-bind:class={`(sourcePolicyDraft.ua || '') === '${preset.val}'
                                  ? 'bg-primary-600 text-white border-primary-600'
                                  : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-primary-400'`}
                                class="px-2 py-0.5 rounded text-[11px] font-mono border transition-colors"
                              >
                                {preset.label}
                              </button>
                            ))}
                          </div>
                          <input
                            type="text"
                            x-model="sourcePolicyDraft.ua"
                            placeholder="留空则跟随全局默认拉取头；可填专属客户端 UA 或 auto-retry"
                            class="w-full px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-900/70 text-slate-800 dark:text-slate-100 focus:outline-none focus:border-primary-500"
                          />
                        </div>

                        {/* Naming & Per-Source Regex Filter Grid */}
                        <div class="grid grid-cols-1 sm:grid-cols-3 gap-2">
                          <div>
                            <label class="block text-[11px] text-slate-500 dark:text-slate-400 mb-0.5">源备注别名 (@name)</label>
                            <input
                              type="text"
                              x-model="sourcePolicyDraft.name"
                              placeholder="如：主力专线机场"
                              class="w-full px-2.5 py-1 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-900/70 text-slate-800 dark:text-slate-100 focus:outline-none focus:border-primary-500"
                            />
                          </div>
                          <div>
                            <label class="block text-[11px] text-slate-500 dark:text-slate-400 mb-0.5">节点前缀 (@prefix)</label>
                            <input
                              type="text"
                              x-model="sourcePolicyDraft.prefix"
                              placeholder="如：[专线] "
                              class="w-full px-2.5 py-1 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-900/70 text-slate-800 dark:text-slate-100 focus:outline-none focus:border-primary-500"
                            />
                          </div>
                          <div>
                            <label class="block text-[11px] text-slate-500 dark:text-slate-400 mb-0.5">节点后缀 (@suffix)</label>
                            <input
                              type="text"
                              x-model="sourcePolicyDraft.suffix"
                              placeholder="如： · 主力"
                              class="w-full px-2.5 py-1 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-900/70 text-slate-800 dark:text-slate-100 focus:outline-none focus:border-primary-500"
                            />
                          </div>
                        </div>

                        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <div>
                            <label class="block text-[11px] text-slate-500 dark:text-slate-400 mb-0.5">正则替换清洗 (@replace，多条用 ;; 分隔)</label>
                            <input
                              type="text"
                              x-model="sourcePolicyDraft.replace"
                              placeholder="如：\[官网.*?\]=>;;专线=>IEPL"
                              class="w-full px-2.5 py-1 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-900/70 text-slate-800 dark:text-slate-100 focus:outline-none focus:border-primary-500"
                            />
                          </div>
                          <div>
                            <div class="flex flex-wrap items-center justify-between gap-1 mb-0.5">
                              <label class="block text-[11px] text-slate-500 dark:text-slate-400">变量重命名模板 (@rename)</label>
                              <div class="flex flex-wrap items-center gap-1">
                                {['$Flag', '$Country', '$DupIndex', '$Protocol', '$Source'].map((tok) => (
                                  <button
                                    type="button"
                                    key={tok}
                                    x-on:click={`appendRenameToken('source', '${tok}')`}
                                    class="px-1.5 py-0.2 rounded text-[10px] font-mono bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:text-primary-600 dark:hover:text-primary-400"
                                  >
                                    {tok}
                                  </button>
                                ))}
                              </div>
                            </div>
                            <input
                              type="text"
                              x-model="sourcePolicyDraft.rename"
                              placeholder="如：$Flag $Country$DupIndex | $Protocol"
                              class="w-full px-2.5 py-1 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-900/70 text-slate-800 dark:text-slate-100 focus:outline-none focus:border-primary-500"
                            />
                          </div>
                        </div>

                        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <div>
                            <label class="block text-[11px] text-slate-500 dark:text-slate-400 mb-0.5">仅保留匹配节点 (@include 正则)</label>
                            <input
                              type="text"
                              x-model="sourcePolicyDraft.include"
                              placeholder="如：香港|日本|新加坡|IEPL"
                              class="w-full px-2.5 py-1 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-900/70 text-slate-800 dark:text-slate-100 focus:outline-none focus:border-primary-500"
                            />
                          </div>
                          <div>
                            <label class="block text-[11px] text-slate-500 dark:text-slate-400 mb-0.5">单源排除节点 (@exclude 正则)</label>
                            <input
                              type="text"
                              x-model="sourcePolicyDraft.exclude"
                              placeholder="如：倍率|测试|游戏"
                              class="w-full px-2.5 py-1 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-900/70 text-slate-800 dark:text-slate-100 focus:outline-none focus:border-primary-500"
                            />
                          </div>
                        </div>

                        {/* Cross-Source Chain Proxy (@dialer & @dialer-copy) */}
                        <div class="p-2.5 rounded-lg bg-slate-50/80 dark:bg-slate-900/60 border border-slate-200/70 dark:border-slate-800 space-y-2">
                          <div class="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                            <div class="sm:col-span-7">
                              <label class="block text-[11px] text-slate-500 dark:text-slate-400 mb-0.5">
                                跨源链式代理 · 前置中转节点或策略组 (<code class="font-mono">@dialer</code>)
                              </label>
                              <input
                                type="text"
                                x-model="sourcePolicyDraft.dialer"
                                x-bind:list="'dialer-candidates-' + src.index"
                                placeholder="填前置节点名或组名（如：香港专线 01），自动映射 Clash / Sing-Box / Surge"
                                class="w-full px-2.5 py-1 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 focus:outline-none focus:border-primary-500"
                              />
                              <datalist x-bind:id="'dialer-candidates-' + src.index">
                                <template x-for="cand in getDialerCandidatesForSource(src.index)" x-bind:key="cand">
                                  <option x-bind:value="cand"></option>
                                </template>
                              </datalist>
                            </div>
                            <div class="sm:col-span-5 sm:pt-4">
                              <label class="inline-flex items-center gap-1.5 cursor-pointer select-none text-slate-700 dark:text-slate-300 text-xs" title="勾选后保留直连原节点，同时额外生成带 [链式] 后缀的中转副本">
                                <input type="checkbox" x-model="sourcePolicyDraft.dialerCopy" class="w-3.5 h-3.5 rounded border-slate-300 dark:border-slate-600 text-primary-600 focus:ring-primary-500" />
                                <span>保留原节点并派生 <code class="font-mono text-[11px]">[链式]</code> 副本</span>
                              </label>
                            </div>
                          </div>
                        </div>

                        {/* Remote Edge-Case Switches: Safe 3xx Redirect & Local Clash Provider Passthrough */}
                        <div x-show="src.kind === 'remote'" class="flex flex-wrap items-center gap-x-5 gap-y-1.5 pt-0.5 text-xs">
                          <label class="inline-flex items-center gap-1.5 cursor-pointer select-none text-slate-700 dark:text-slate-300" title="部分机场订阅会触发 3xx 重定向到新域名或 CDN 地址；开启后自动跟随最多 3 跳且每跳均经过公网 HTTPS 安全校验">
                            <input type="checkbox" x-model="sourcePolicyDraft.redirect" class="w-3.5 h-3.5 rounded border-slate-300 dark:border-slate-600 text-primary-600 focus:ring-primary-500" />
                            <span>允许安全 HTTPS 3xx 重定向跟随 (<code class="font-mono text-[11px]">@redirect=follow</code>)</span>
                          </label>

                          <label class="inline-flex items-center gap-1.5 cursor-pointer select-none text-slate-700 dark:text-slate-300" title="当机场开启 Cloudflare Bot Fight / 封禁 Worker 机房 IP 导致改 UA 仍 403 时，在「自定义」Clash 配置中生成带独立请求头的 proxy-providers 交由本机 Clash Party 直连拉取">
                            <input type="checkbox" x-model="sourcePolicyDraft.passthrough" class="w-3.5 h-3.5 rounded border-slate-300 dark:border-slate-600 text-primary-600 focus:ring-primary-500" />
                            <span>CF 封禁机房 IP 时交由本机 Clash 直连 (<code class="font-mono text-[11px]">@passthrough=provider</code>)</span>
                          </label>

                          <label class="inline-flex items-center gap-1.5 cursor-pointer select-none text-slate-700 dark:text-slate-300" title="同域名嵌套 proxy-providers 默认自动单层展开；当上游订阅将节点托管在独立跨域名 CDN 的 proxy-providers 中时，勾选此项授权单层展开（自动剥离跨域名自定义敏感请求头）">
                            <input type="checkbox" x-model="sourcePolicyDraft.expandProviders" class="w-3.5 h-3.5 rounded border-slate-300 dark:border-slate-600 text-primary-600 focus:ring-primary-500" />
                            <span>允许展开跨域名嵌套 Provider (<code class="font-mono text-[11px]">@expand-providers</code>)</span>
                          </label>
                        </div>

                        <div class="flex flex-wrap items-center justify-end gap-2 pt-1">
                          <button
                            type="button"
                            x-show="hasActiveSourceDirectives(src)"
                            x-on:click="resetSourcePolicy(src)"
                            x-bind:disabled="sourcePolicySaving || previewLoading"
                            class="px-2.5 py-1 rounded-lg text-xs font-medium bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:text-rose-600 dark:hover:text-rose-400 transition-colors disabled:opacity-50"
                          >
                            恢复此源默认
                          </button>
                          <button
                            type="button"
                            x-on:click="applySourcePolicy(src, true)"
                            x-bind:disabled="sourcePolicySaving || previewLoading"
                            class="px-3 py-1 rounded-lg text-xs font-semibold bg-primary-600 hover:bg-primary-500 text-white transition-colors disabled:opacity-50 flex items-center gap-1.5"
                          >
                            <i class="fas text-[10px]" x-bind:class="sourcePolicySaving ? 'fa-spinner fa-spin' : 'fa-check'"></i>
                            <span x-text="sourcePolicySaving ? '正在写回并重检…' : '应用到此源并重新体检'"></span>
                          </button>
                        </div>
                      </div>

                      {/* Section 3: Source Details & Raw Input Source Code */}
                      <div class="pt-2 border-t border-slate-200/70 dark:border-slate-800/80 space-y-1.5">
                        <div class="flex flex-wrap items-center justify-between gap-2">
                          <div class="flex items-center gap-2">
                            <span class="font-semibold text-slate-800 dark:text-slate-200">详情 / 源码</span>
                            <span class="font-mono text-[11px] text-slate-400" x-text="(src.kindLabel || '输入源') + ' · 第 ' + src.startLine + (src.endLine > src.startLine ? ('–' + src.endLine) : '') + ' 行'"></span>
                          </div>
                          <div class="flex items-center gap-1.5">
                            <button
                              type="button"
                              x-on:click="jumpToSourceLine(src)"
                              class="px-2 py-0.5 rounded-md text-[11px] font-medium bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:text-primary-600 dark:hover:text-primary-400 transition-colors"
                            >
                              定位到编辑器
                            </button>
                            <button
                              type="button"
                              x-on:click="copySourceRawText(src)"
                              class="px-2 py-0.5 rounded-md text-[11px] font-medium bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:text-primary-600 dark:hover:text-primary-400 transition-colors"
                            >
                              复制源码
                            </button>
                          </div>
                        </div>

                        <div class="max-h-40 overflow-auto thin-scroll rounded-lg border border-slate-200/80 dark:border-slate-800 bg-slate-50 dark:bg-[#070b12] p-2 font-mono text-[11px]">
                          <template x-for="lineItem in getSourceRawLines(src)" x-bind:key="lineItem.lineNumber">
                            <div class="flex items-start gap-2.5 leading-relaxed">
                              <span class="select-none text-slate-400 dark:text-slate-600 w-9 text-right shrink-0 tabular-nums" x-text="'L' + lineItem.lineNumber"></span>
                              <span class="text-slate-700 dark:text-slate-200 break-all whitespace-pre-wrap flex-1" x-text="lineItem.content"></span>
                            </div>
                          </template>
                        </div>
                      </div>
                    </div>
                  </div>
                </template>
              </div>
            </div>

            {/* Global Protocol & Region Breakdown Chips (Alpine-safe x-for without destructuring) */}
            <div class="flex flex-wrap gap-1.5" x-show="toCountEntries(previewData?.protocolCounts).length > 0">
              <template x-for="entry in toCountEntries(previewData?.protocolCounts)" x-bind:key="entry.label">
                <span class="px-2.5 py-1 rounded-lg text-xs font-mono bg-primary-50/80 dark:bg-primary-950/50 text-primary-700 dark:text-primary-300 border border-primary-200/60 dark:border-primary-800/50 tabular-nums">
                  <span x-text="entry.label"></span>
                  <span class="ml-1 opacity-75" x-text="'×' + entry.count"></span>
                </span>
              </template>
              <template x-for="entry in toCountEntries(previewData?.regionCounts)" x-bind:key="entry.label">
                <span class="px-2.5 py-1 rounded-lg text-xs font-mono bg-slate-100/90 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 tabular-nums">
                  <span x-text="entry.label"></span>
                  <span class="ml-1 opacity-70" x-text="'×' + entry.count"></span>
                </span>
              </template>
            </div>

            {/* Compatibility & Source Warnings */}
            <div x-show="(previewData?.warnings?.length || 0) > 0" class="p-3 rounded-xl bg-amber-50/80 dark:bg-amber-950/35 border border-amber-200/70 dark:border-amber-800/50 space-y-1">
              <template x-for="(warn, wIdx) in (previewData?.warnings || [])" x-bind:key="wIdx">
                <p class="text-xs text-amber-800 dark:text-amber-300 flex items-start gap-2">
                  <i class="fas fa-triangle-exclamation text-[11px] mt-0.5 text-amber-500"></i>
                  <span x-text="warn"></span>
                </p>
              </template>
            </div>

            {/* Full Merged Redacted Node List (Expand / Collapse smoothly via togglePreviewNodesTable, no nested x-cloak) */}
            <div
              id="preview-nodes-table-wrap"
              x-show="showPreviewNodesTable && (previewData?.nodes?.length || 0) > 0"
              class="border border-slate-200/80 dark:border-slate-800 rounded-xl overflow-hidden"
            >
              <div class="px-3 py-2 bg-slate-50/80 dark:bg-slate-900/60 border-b border-slate-200/70 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                <div class="relative flex-1 min-w-[180px]">
                  <i class="fas fa-search text-[11px] text-slate-400 absolute left-2.5 top-2"></i>
                  <input
                    type="text"
                    x-model="nodeSearchQuery"
                    placeholder="在节点清单中按节点名、协议、地区检索…"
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
                      <tr
                        x-on:click="toggleInspectNode(node, 'global', nIdx)"
                        title="点击查看该节点源码"
                        class="cursor-pointer transition-colors"
                        x-bind:class="isInspectedNode(node, 'global', nIdx)
                          ? 'bg-primary-50/80 dark:bg-primary-950/35'
                          : 'hover:bg-slate-50/80 dark:hover:bg-slate-800/40'"
                      >
                        <td class="py-1.5 px-3 text-slate-400 tabular-nums" x-text="nIdx + 1"></td>
                        <td class="py-1.5 px-3 font-sans font-medium text-slate-800 dark:text-slate-200 max-w-[220px]">
                          <div class="flex items-center gap-1.5">
                            <i
                              class="fas fa-code text-[10px] shrink-0 transition-colors"
                              x-bind:class="isInspectedNode(node, 'global', nIdx) ? 'text-primary-600 dark:text-primary-400' : 'text-slate-300 dark:text-slate-600'"
                            ></i>
                            <span class="truncate" x-text="node.name"></span>
                            <span
                              x-show="node.dialerProxy"
                              class="shrink-0 px-1.5 py-0.5 rounded text-[10px] font-mono bg-fuchsia-50 dark:bg-fuchsia-950/70 text-fuchsia-700 dark:text-fuchsia-300 border border-fuchsia-200/60 dark:border-fuchsia-800/50"
                              x-bind:title="'链式前置代理: ' + (node.dialerProxy || '')"
                              x-text="'⛓ ' + (node.dialerProxy || '')"
                            ></span>
                            <span
                              x-show="node.unsupportedClients && node.unsupportedClients.length > 0"
                              class="shrink-0 px-1.5 py-0.5 rounded text-[10px] bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400"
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
                              x-bind:class="nodeDelayMap[node.name] < 350 ? 'bg-emerald-50 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300' : 'bg-amber-50 dark:bg-amber-950/70 text-amber-700 dark:text-amber-300'"
                              x-text="nodeDelayMap[node.name] + 'ms'"
                            ></span>
                            <span
                              x-show="nodeDelayMap[node.name] === -1"
                              class="shrink-0 px-1.5 py-0.5 rounded text-[10px] font-mono bg-red-100 dark:bg-red-950/70 text-red-700 dark:text-red-300"
                            >超时不通</span>
                            <span
                              x-show="!node.isInfoHint && Boolean(getNodeIpBadgeText(node, nIdx))"
                              class="shrink-0 px-1.5 py-0.5 rounded text-[10px] font-mono border"
                              x-bind:class="getNodeIpBadgeClass(node, nIdx)"
                              x-text="getNodeIpBadgeText(node, nIdx)"
                            ></span>
                          </div>
                        </td>
                        <td class="py-1.5 px-3">
                          <span class="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-[11px]" x-text="node.protocol"></span>
                        </td>
                        <td class="py-1.5 px-3 text-slate-600 dark:text-slate-400" x-text="node.region"></td>
                        <td class="py-1.5 px-3 text-slate-500 dark:text-slate-400 text-[11px]" x-text="node.sourceIndex ? ('#' + node.sourceIndex) : '-'"></td>
                        <td class="py-1.5 px-3 text-right font-sans">
                          <div class="inline-flex items-center justify-end gap-1">
                            <button
                              type="button"
                              x-show="!node.isInfoHint"
                              {...{ 'x-on:click.stop': "toggleProbeNodeIp(node, 'global', nIdx)" }}
                              class="px-2 py-0.5 rounded text-[11px] transition-colors inline-flex items-center gap-1"
                              x-bind:class="isInspectedIpNode(node, 'global', nIdx)
                                ? 'bg-cyan-600 text-white font-medium'
                                : 'text-cyan-700 dark:text-cyan-400 hover:bg-cyan-50 dark:hover:bg-cyan-950/50'"
                              title="通过 ip.sb 与 ipx.al 探查该节点 IP、ASN 与纯净度评分"
                            >
                              <i class="fas text-[10px]" x-bind:class="isNodeIpProbing(node, nIdx) ? 'fa-spinner fa-spin' : 'fa-shield-halved'"></i>
                              <span x-text="isInspectedIpNode(node, 'global', nIdx) ? '收起IP' : 'IP 质量'"></span>
                            </button>
                            <button
                              type="button"
                              {...{ 'x-on:click.stop': 'openSingleNodeQrModal(node, nIdx)' }}
                              class="px-2 py-0.5 rounded text-[11px] text-slate-600 dark:text-slate-300 hover:text-primary-600 dark:hover:text-primary-400 hover:bg-primary-50 dark:hover:bg-primary-950/50 transition-colors inline-flex items-center gap-1"
                              title="生成该单节点分享二维码（纯本地离线生成，零云端请求）"
                            >
                              <i class="fas fa-qrcode text-[10px]"></i>
                              <span>二维码</span>
                            </button>
                            <button
                              type="button"
                              {...{ 'x-on:click.stop': "toggleInspectNode(node, 'global', nIdx)" }}
                              class="px-2 py-0.5 rounded text-[11px] transition-colors"
                              x-bind:class="isInspectedNode(node, 'global', nIdx)
                                ? 'bg-primary-600 text-white font-medium'
                                : 'text-primary-600 dark:text-primary-400 hover:bg-primary-50 dark:hover:bg-primary-950/50'"
                              x-text="isInspectedNode(node, 'global', nIdx) ? '收起源码' : '源码'"
                            ></button>
                            <button
                              type="button"
                              x-show="node.removableSingle"
                              {...{ 'x-on:click.stop': 'removeSingleNode(node)' }}
                              class="px-2 py-0.5 rounded text-[11px] text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50 transition-colors"
                            >
                              移除该行
                            </button>
                            <button
                              type="button"
                              x-show="!node.removableSingle"
                              {...{ 'x-on:click.stop': 'excludeSingleNode(node)' }}
                              class="px-2 py-0.5 rounded text-[11px] text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 transition-colors"
                              title="将该远程订阅内的节点加入动态屏蔽名单"
                            >
                              屏蔽节点
                            </button>
                            <button
                              type="button"
                              x-show="!node.removableSingle && node.sourceIndex"
                              {...{ 'x-on:click.stop': 'openInspectSourceByIndex(node.sourceIndex)' }}
                              class="px-1.5 py-0.5 rounded text-[11px] text-slate-500 dark:text-slate-400 hover:text-primary-600 dark:hover:text-primary-400 transition-colors"
                            >
                              查看源
                            </button>
                          </div>
                        </td>
                      </tr>
                    </template>
                  </tbody>
                </table>
              </div>
              {renderNodeSourceViewer(
                "inspectedNodeContext === 'global' && Boolean(inspectedNodeKey)",
                'border-t border-slate-200/80 dark:border-slate-800 p-3 bg-slate-50/70 dark:bg-[#080d17]'
              )}
              {renderNodeIpProbeViewer(
                "inspectedIpContext === 'global' && Boolean(inspectedIpKey)",
                'border-t border-cyan-200/80 dark:border-cyan-800/70 p-3 bg-slate-50/70 dark:bg-[#080d17]'
              )}
            </div>
          </div>
        </section>

        {/* Compact Active Policy Summary Strip on Aggregator Workspace (Replaces Full Settings Clutter) */}
        <div
          id="hub-policy-summary-strip"
          x-show="activeWorkspace === 'hub'"
          class="bg-white/85 dark:bg-[#111726]/85 rounded-2xl border border-slate-200/80 dark:border-slate-800/90 px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
        >
          <div class="flex flex-wrap items-center gap-1.5 min-w-0 text-xs">
            <span class="inline-flex items-center gap-1.5 text-slate-500 dark:text-slate-400 font-medium mr-1">
              <i class="fas fa-sliders text-[11px] text-primary-500"></i>
              <span>{isEn ? 'Active Policy:' : '当前生效策略：'}</span>
            </span>
            <template x-for="pill in getActivePolicyPills()" x-bind:key="pill">
              <span
                class="px-2 py-0.5 rounded-md text-[11px] font-medium bg-slate-100/90 dark:bg-slate-800/90 text-slate-700 dark:text-slate-200 border border-slate-200/70 dark:border-slate-700/70"
                x-text="pill"
              ></span>
            </template>
          </div>
          <button
            type="button"
            x-on:click="switchWorkspace('rules')"
            class="self-start sm:self-auto px-3 py-1.5 rounded-xl text-xs font-semibold text-primary-600 dark:text-primary-400 bg-primary-50/80 dark:bg-primary-950/50 border border-primary-200/70 dark:border-primary-800/60 hover:bg-primary-100/80 dark:hover:bg-primary-900/50 transition-colors flex items-center gap-1.5 shrink-0"
          >
            <span>{isEn ? 'Customize Rules & Base' : '调整规则与底包'}</span>
            <i class="fas fa-arrow-right text-[10px]"></i>
          </button>
        </div>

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

          {/* Collapsible Output-Only Custom-Mode Routing, Custom Rules & Base Config Drawer */}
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
        </section>

        {/* Zone 3: Unified Bottom Action Bar (Danger-Red Reset + Single Primary Generate Subscription Button) */}
        <section
          id="bottom-submit-bar"
          class="bg-white/95 dark:bg-[#111726]/95 rounded-2xl border p-4 sm:px-5 sm:py-3.5 shadow-[0_1px_3px_rgba(15,23,42,0.03)] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          x-bind:class="linksStale ? 'border-amber-300 dark:border-amber-700/80 ring-1 ring-amber-400/25' : 'border-slate-200/80 dark:border-slate-800/90'"
        >
          <div class="flex items-center gap-3 min-w-0">
            <button
              id="bottom-reset-btn"
              type="button"
              x-on:click="clearAll()"
              x-bind:disabled="!hasResettableState()"
              class="py-2.5 px-4 bg-red-50 dark:bg-red-950/50 text-red-600 dark:text-red-400 border border-red-200 dark:border-red-800/80 rounded-xl text-xs sm:text-sm font-semibold hover:bg-red-600 hover:text-white dark:hover:bg-red-600 dark:hover:text-white hover:border-red-600 transition-colors flex items-center justify-center gap-1.5 shrink-0 disabled:opacity-40 disabled:pointer-events-none"
              title={isEn ? 'Reset and clear all input sources and custom configurations' : '重置并清空所有输入源与自定义配置'}
            >
              <i class="fas fa-trash-can text-xs"></i>
              <span>{isEn ? 'Reset' : '重置'}</span>
            </button>

            <p
              class="text-xs leading-snug"
              x-bind:class="linksStale ? 'text-amber-700 dark:text-amber-300 font-medium' : 'text-slate-500 dark:text-slate-400'"
              x-text="linksStale
                ? '输入或配置已变更，点击右侧「生成订阅」自动套用最新改动'
                : (clashMode === 'custom'
                    ? '自动套用当前规则策略，一键生成 Clash / Sing-Box / Surge / Loon / QuanX / Surfboard 多端订阅'
                    : '纯净节点池模式：仅输出无损去重与过滤后的干净节点池')"
            ></p>
          </div>

          <button
            id="bottom-generate-btn"
            type="submit"
            x-bind:disabled="loading"
            class="py-2.5 px-6 rounded-xl text-xs sm:text-sm font-semibold text-white shadow-sm transition-colors flex items-center justify-center gap-2 shrink-0 disabled:opacity-60"
            x-bind:class="linksStale ? 'bg-amber-600 hover:bg-amber-500' : 'bg-slate-900 hover:bg-slate-800 dark:bg-primary-600 dark:hover:bg-primary-500'"
          >
            <i class="fas text-xs" x-bind:class="loading ? 'fa-spinner fa-spin' : 'fa-bolt'"></i>
            <span x-text="loading ? processingText : convertText">{t('convert')}</span>
          </button>
        </section>
      </form>

      {/* Zone 4: Subscription Links Output Panel (Persistent Until User Explicitly Clicks "收起面板") */}
      <div
        id="workbench-output"
        x-cloak
        x-show="generatedLinks && (activeWorkspace === 'hub' || activeWorkspace === 'rules')"
        x-transition:enter="transition ease-out duration-200"
        x-transition:enter-start="opacity-0 -translate-y-1"
        x-transition:enter-end="opacity-100 translate-y-0"
        class="bg-white/95 dark:bg-[#111726]/95 rounded-2xl border border-primary-200/80 dark:border-primary-800/70 ring-1 ring-primary-500/10 shadow-sm overflow-hidden"
      >
        <section
          id="subscription-results"
          x-data="{ copied: null }"
          class="p-4 sm:p-5 space-y-4"
        >
          {/* Non-Duplicate Stale Notice */}
          <div
            x-show="linksStale"
            class="px-3.5 py-2.5 rounded-xl bg-amber-50/90 dark:bg-amber-950/50 border border-amber-300/80 dark:border-amber-700/70 flex items-center gap-2 text-xs text-amber-900 dark:text-amber-200 font-medium"
          >
            <i class="fas fa-rotate text-amber-500 text-xs"></i>
            <span>上方输入或配置已变更，点击上方「生成订阅」即可更新最新链接。</span>
          </div>

          {/* Header + Explicit Collapse Button */}
          <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-200/70 dark:border-slate-800">
            <div class="flex items-center gap-2.5">
              <span class="w-7 h-7 rounded-lg bg-primary-50 dark:bg-primary-950/70 text-primary-600 dark:text-primary-400 border border-primary-200/60 dark:border-primary-800/50 flex items-center justify-center shrink-0">
                <i class="fas fa-link text-xs"></i>
              </span>
              <div>
                <h2 class="text-sm font-semibold text-slate-900 dark:text-white flex flex-wrap items-center gap-2">
                  <span>{t('subscriptionLinks')}</span>
                  <span
                    class="px-2 py-0.5 rounded-full text-[11px] font-medium"
                    x-bind:class="shortenedLinks ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 border border-emerald-200/60 dark:border-emerald-800/50' : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'"
                    x-text="shortenedLinks ? '固定短链（客户端可直接导入）' : '实时长链接'"
                  ></span>
                </h2>
                <p class="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  生成固定短链后，相同订阅链接自动复用已有短码不重复占用空间；后续增删节点保留同一短码重新发布即可原址更新。
                </p>
              </div>
            </div>

            <button
              id="collapse-results-btn"
              type="button"
              x-on:click="collapseSubscriptionResults()"
              class="self-end sm:self-center px-2.5 py-1 rounded-lg text-xs text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors flex items-center gap-1 shrink-0"
              aria-label={isEn ? 'Collapse subscription links' : '收起订阅面板'}
            >
              <i class="fas fa-times text-[10px]"></i>
              <span>{isEn ? 'Collapse' : '收起面板'}</span>
            </button>
          </div>

          {/* Short Link Control Bar */}
          <div class="p-3 rounded-xl bg-slate-50/80 dark:bg-slate-900/50 border border-slate-200/70 dark:border-slate-800 space-y-2.5">
            <div class="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
              <div class="flex-1 flex items-center gap-2">
                <span class="text-xs font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap">{t('customShortCode')}:</span>
                <input
                  type="text"
                  x-model="customShortCode"
                  placeholder="留空自动生成或复用随机安全短码（私有模式须 24–128 位）"
                  class="w-full px-3 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/90 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-primary-500/25 focus:border-primary-500"
                />
                <button
                  type="button"
                  x-on:click="generateRandomShortCode()"
                  class="px-2.5 py-1.5 rounded-lg text-xs font-medium bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0"
                  title="生成全新 32 位随机安全短码"
                >
                  随机短码
                </button>
              </div>
              <div class="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  x-show="shortenedLinks || (customShortCode && customShortCode.trim())"
                  x-on:click="rotateShortCode()"
                  x-bind:disabled="rotatingShortCode || shortening"
                  class="px-3 py-1.5 rounded-lg text-xs font-medium bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-300 border border-rose-200/80 dark:border-rose-800/60 hover:bg-rose-100 dark:hover:bg-rose-900/50 transition-colors flex items-center gap-1 whitespace-nowrap"
                  title="立即在后台销毁旧短码并换发全新随机短链（防旧链接外泄）"
                >
                  <i class="fas fa-rotate text-[10px]" x-bind:class="rotatingShortCode ? 'fa-spin' : ''"></i>
                  <span x-text="rotatingShortCode ? '轮换中…' : '轮换短码'"></span>
                </button>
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
            </div>

            <div class="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-200/60 dark:border-slate-800/70 text-xs">
              <label class="inline-flex items-center gap-2 cursor-pointer select-none text-slate-700 dark:text-slate-300" title="开启后，普通浏览器（Mozilla/5.0）或微信/Telegram 链接预览爬虫访问短链直接返回伪装 404，仅放行 Clash/Sing-Box/Surge/Shadowrocket 等代理客户端 UA；切换后点击「生成订阅」并发布短链生效">
                <input type="checkbox" x-model="clientOnlyShortLink" class="w-3.5 h-3.5 rounded border-slate-300 dark:border-slate-600 text-primary-600 focus:ring-primary-500" />
                <span>禁止浏览器与聊天预览爬虫直接打开订阅链接（仅放行代理客户端 UA，防泄露并省 CF 配额）</span>
              </label>
            </div>
          </div>

          {/* Compact 2-Column Responsive Grid for Adaptive + 4-Target Links */}
          <div class="grid grid-cols-1 lg:grid-cols-2 gap-3">
            {LINK_FIELDS.map((field) => {
              const fieldTitle = field.customTitle ? (isEn ? field.customTitleEn : field.customTitle) : t(field.labelKey);
              return (
              <div
                key={field.key}
                x-show={`generatedLinks?.${field.key}`}
                x-bind:class={field.key === 'auto' ? "'lg:col-span-2'" : (field.key === 'clash' ? "clashMode === 'inline' ? 'lg:col-span-2' : ''" : undefined)}
                class="p-3 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/40 dark:bg-[#0c111d]/70 space-y-2.5"
              >
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <div class="flex items-center gap-2">
                    <span class={`px-1.5 py-0.5 text-[10px] font-mono font-semibold rounded border ${field.accent}`}>
                      {field.badge}
                    </span>
                    <span class="text-xs font-semibold text-slate-800 dark:text-slate-200">{fieldTitle}</span>
                  </div>

                  <div class="flex flex-wrap items-center gap-1">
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
                      x-on:click={`openQrModal('${fieldTitle}', '${field.key}')`}
                      class="px-2 py-1 rounded-md text-xs font-medium bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200/80 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors flex items-center gap-1"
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
                        title={field.key === 'clash' ? '一键唤起 Clash Party / Clash Verge 导入远程订阅（自动短链防截断）' : '一键唤起本地客户端导入（自动短链防截断）'}
                      >
                        <i class="fas fa-bolt text-[10px]"></i>
                        <span>{field.key === 'clash' ? '导入 Clash' : '一键导入'}</span>
                      </button>
                    ) : null}

                    {field.key === 'clash' ? (
                      <button
                        type="button"
                        x-on:click="importToClient('clash', 'mihomo')"
                        class="px-2 py-1 rounded-md text-xs font-medium bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200/80 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors inline-flex items-center gap-1"
                        title="一键唤起 Mihomo Party 导入订阅"
                      >
                        <span>Mihomo</span>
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

                    <a
                      x-bind:href={`(shortenedLinks || generatedLinks)?.${field.key}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      class="px-2 py-1 rounded-md text-xs bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200/80 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors"
                      title="在新窗口打开 / 下载配置"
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
              );
            })}
          </div>

          {/* Collapsible Extended Dedicated Client Targets (Loon / Quantumult X / Surfboard / Clash Legacy) */}
          <div
            x-show="clashMode === 'custom' && (generatedLinks?.loon || generatedLinks?.quanx || generatedLinks?.surfboard || generatedLinks?.clashLegacy)"
            class="pt-1 space-y-3"
          >
            <button
              id="toggle-extended-clients-btn"
              type="button"
              x-on:click="showExtendedClientLinks = !showExtendedClientLinks"
              class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 hover:bg-slate-100/80 dark:hover:bg-slate-800/60 transition-colors flex items-center justify-between gap-2 text-xs"
            >
              <div class="flex flex-wrap items-center gap-2">
                <i class="fas fa-mobile-screen-button text-primary-500"></i>
                <span class="font-semibold text-slate-700 dark:text-slate-200">
                  {isEn ? 'More Client Targets (Loon · Quantumult X · Surfboard · Clash Legacy)' : '更多专属客户端订阅（Loon · Quantumult X · Surfboard · Clash Legacy）'}
                </span>
                <span class="text-[11px] text-slate-400 dark:text-slate-500 hidden sm:inline">
                  自动剔除各端内核不支持的协议并共享同一固定短码
                </span>
              </div>
              <span class="inline-flex items-center gap-1 text-primary-600 dark:text-primary-400 font-medium shrink-0">
                <span x-text="showExtendedClientLinks ? '收起' : '展开 4 端'"></span>
                <i class="fas fa-chevron-down text-[10px] transition-transform duration-200" x-bind:class="showExtendedClientLinks ? 'rotate-180' : ''"></i>
              </span>
            </button>

            <div
              x-show="showExtendedClientLinks"
              class="grid grid-cols-1 lg:grid-cols-2 gap-3"
            >
              {EXTENDED_LINK_FIELDS.map((field) => {
                const fieldTitle = isEn ? field.customTitleEn : field.customTitle;
                return (
                  <div
                    key={field.key}
                    x-show={`generatedLinks?.${field.key}`}
                    class="p-3 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/40 dark:bg-[#0c111d]/70 space-y-2.5"
                  >
                    <div class="flex flex-wrap items-center justify-between gap-2">
                      <div class="flex items-center gap-2 min-w-0">
                        <span class={`px-1.5 py-0.5 text-[10px] font-mono font-semibold rounded border shrink-0 ${field.accent}`}>
                          {field.badge}
                        </span>
                        <span class="text-xs font-semibold text-slate-800 dark:text-slate-200 truncate">{fieldTitle}</span>
                      </div>

                      <div class="flex flex-wrap items-center gap-1">
                        <button
                          type="button"
                          x-on:click={`navigator.clipboard.writeText((shortenedLinks || generatedLinks)?.${field.key}); copied = '${field.key}'; notify('${t('copied')}', 'success'); setTimeout(() => copied = null, 2000)`}
                          class="px-2.5 py-1 rounded-md text-xs font-medium transition-colors flex items-center gap-1"
                          x-bind:class={`copied === '${field.key}'
                            ? 'bg-emerald-600 text-white'
                            : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200/80 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700'`}
                        >
                          <i class="fas text-[11px]" x-bind:class={`copied === '${field.key}' ? 'fa-check' : 'fa-copy'`}></i>
                          <span x-text={`copied === '${field.key}' ? '${t('copied')}' : '${t('copy')}'`}></span>
                        </button>

                        <button
                          type="button"
                          x-on:click={`openQrModal('${fieldTitle}', '${field.key}')`}
                          class="px-2 py-1 rounded-md text-xs font-medium bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200/80 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors flex items-center gap-1"
                          title="二维码扫码导入"
                        >
                          <i class="fas fa-qrcode text-xs"></i>
                        </button>

                        {field.clientScheme ? (
                          <button
                            type="button"
                            x-on:click={`importToClient('${field.key}')`}
                            class="px-2.5 py-1 rounded-md text-xs font-medium bg-primary-600 hover:bg-primary-500 text-white transition-colors inline-flex items-center gap-1"
                          >
                            <i class="fas fa-bolt text-[10px]"></i>
                            <span>一键导入</span>
                          </button>
                        ) : null}

                        <a
                          x-bind:href={`(shortenedLinks || generatedLinks)?.${field.key}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          class="px-2 py-1 rounded-md text-xs bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200/80 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors"
                          title="在新窗口打开 / 下载配置"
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
                );
              })}
            </div>
          </div>
        </section>
      </div>

      {/* Workspace 2: 100% Pure-Browser Offline Bidirectional Format Converter (Zero Worker Requests) */}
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

          <div class="flex flex-wrap items-center gap-2 shrink-0">
            <button
              id="converter-import-hub-btn"
              type="button"
              x-on:click="importFromAggregatorToConverter()"
              class="px-3.5 py-2 rounded-xl border border-slate-200/90 dark:border-slate-700/80 bg-white dark:bg-[#111726] text-slate-700 dark:text-slate-200 hover:border-primary-400 dark:hover:border-primary-600 hover:text-primary-600 dark:hover:text-primary-400 text-xs font-semibold transition-colors flex items-center gap-2 shadow-2xs"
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
              class="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-primary-600 dark:hover:bg-primary-500 text-white text-xs font-semibold transition-colors flex items-center gap-1.5 shadow-2xs disabled:opacity-45 disabled:pointer-events-none"
              title="将当前转换的节点提取为纯净链接并送回「订阅聚合」生成多端固定短链"
            >
              <i class="fas fa-paper-plane text-[11px]"></i>
              <span>送回聚合生成短链</span>
            </button>
          </div>
        </div>

        {/* Target Format Selector + Scope Toggle + One-Click Bidirectional Swap Bar */}
        <div class="bg-white/95 dark:bg-[#111726]/95 rounded-2xl border border-slate-200/80 dark:border-slate-800/90 p-3.5 sm:p-4 shadow-[0_1px_3px_rgba(15,23,42,0.03)] space-y-3">
          <div class="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
            {/* 9 Target Format Pills */}
            <div class="flex flex-wrap items-center gap-1.5">
              <span class="text-xs font-semibold text-slate-500 dark:text-slate-400 mr-1">目标格式：</span>
              <template x-for="fmt in getConverterTargetList()" x-bind:key="fmt.id">
                <button
                  type="button"
                  x-on:click="setConverterTarget(fmt.id)"
                  class="px-2.5 py-1.5 rounded-xl text-xs font-medium border transition-all flex items-center gap-1.5"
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
              textareaClass="h-[440px] sm:h-[480px] !resize-none"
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
              textareaClass="h-[440px] sm:h-[480px] !resize-none"
              placeholder="左侧输入任意节点或配置文件后，此处将即时离线生成目标配置或分享链接（零网络请求）…"
            />
          </div>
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
          <div class="flex items-center justify-between gap-2">
            <h3
              class="text-sm font-semibold text-slate-900 dark:text-white truncate"
              x-text="qrModalIsSingleNode ? ('单节点分享 · ' + qrModalTitle) : (qrModalTitle + ' · 扫码导入')"
            ></h3>
            <button type="button" x-on:click="qrModalOpen = false" class="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 shrink-0">
              <i class="fas fa-times text-sm"></i>
            </button>
          </div>

          <div x-show="qrModalIsSingleNode && qrModalNodeMeta" class="flex items-center justify-center">
            <span
              class="px-2.5 py-0.5 rounded-full text-[11px] font-mono bg-primary-50 dark:bg-primary-950/60 text-primary-700 dark:text-primary-300 border border-primary-200/70 dark:border-primary-800/60"
              x-text="qrModalNodeMeta"
            ></span>
          </div>

          <div x-show="!qrModalIsSingleNode && qrModalFieldKey !== 'xray'" class="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800/90 text-xs">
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

          <div x-show="!qrModalIsSingleNode && qrModalFieldKey === 'clash' && qrModalMode !== 'raw'" class="flex items-center justify-center gap-1.5 text-[11px]">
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
          <p x-show="qrModalIsSingleNode" class="text-[11px] text-slate-500 dark:text-slate-400">
            客户端（Shadowrocket / v2rayNG / NekoBox / Sing-Box / Stash / Surge 等）扫码即可直接导入此节点
          </p>
          <p class="text-[11px] text-slate-500 dark:text-slate-400 font-mono break-all line-clamp-2" x-text="qrModalUrl"></p>

          <div class="flex items-center justify-center gap-2 pt-1">
            <button
              type="button"
              x-on:click="navigator.clipboard.writeText(qrModalUrl); notify(qrModalIsSingleNode ? '已复制单节点分享链接' : '已复制二维码链接', 'success')"
              class="flex-1 py-1.5 px-3 rounded-lg text-xs font-medium bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
              x-text="qrModalIsSingleNode ? '复制节点链接' : '复制链接'"
            ></button>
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

      {/* Operation History Modal (Triggered from Top Navbar "操作历史", Reverse Chronological by Date) */}
      <div
        id="operation-history-modal"
        x-cloak
        x-show="snapshotDrawerOpen"
        {...{ 'x-on:keydown.escape.window': 'snapshotDrawerOpen = false' }}
        class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs"
      >
        <div
          {...{ 'x-on:click.outside': 'snapshotDrawerOpen = false' }}
          class="bg-white dark:bg-[#111726] border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xl max-w-2xl w-full max-h-[85vh] flex flex-col overflow-hidden text-left"
        >
          <div class="px-5 py-4 border-b border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-3">
            <div class="flex items-center gap-2.5">
              <span class="w-8 h-8 rounded-xl bg-amber-50 dark:bg-amber-950/70 text-amber-600 dark:text-amber-400 border border-amber-200/70 dark:border-amber-800/60 flex items-center justify-center">
                <i class="fas fa-clock-rotate-left text-xs"></i>
              </span>
              <div>
                <h3 class="text-sm font-semibold text-slate-900 dark:text-white">操作历史（按时间倒序）</h3>
                <p class="text-[11px] text-slate-500 dark:text-slate-400">
                  仅生成最终订阅链接才同步后端 KV（Gzip 压缩，相同订阅链接自动去重不重复占用空间）；节点体检仅保存在本机。
                </p>
              </div>
            </div>
            <button type="button" x-on:click="snapshotDrawerOpen = false" class="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-1">
              <i class="fas fa-times text-sm"></i>
            </button>
          </div>

          <div class="px-5 py-2.5 border-b border-slate-200/70 dark:border-slate-800/80 bg-slate-50/70 dark:bg-slate-900/40 flex flex-wrap items-center justify-between gap-2">
            <div class="inline-flex bg-slate-200/70 dark:bg-slate-800 rounded-lg p-0.5 text-xs">
              <button
                type="button"
                x-on:click="snapshotFilter = 'all'"
                x-bind:class="snapshotFilter === 'all' ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white font-semibold shadow-xs' : 'text-slate-500 dark:text-slate-400'"
                class="px-2.5 py-1 rounded-md transition-all"
              >
                <span x-text="'全部 (' + getTotalSnapshotCount() + ')'"></span>
              </button>
              <button
                type="button"
                x-on:click="snapshotFilter = 'synced'"
                x-bind:class="snapshotFilter === 'synced' ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white font-semibold shadow-xs' : 'text-slate-500 dark:text-slate-400'"
                class="px-2.5 py-1 rounded-md transition-all"
              >
                <span x-text="'已同步订阅 (' + syncedSnapshots.length + ')'"></span>
              </button>
              <button
                type="button"
                x-on:click="snapshotFilter = 'local'"
                x-bind:class="snapshotFilter === 'local' ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white font-semibold shadow-xs' : 'text-slate-500 dark:text-slate-400'"
                class="px-2.5 py-1 rounded-md transition-all"
              >
                <span x-text="'本机体检 (' + localSnapshots.length + ')'"></span>
              </button>
            </div>

            <div class="flex items-center gap-2 text-xs">
              <span x-show="!snapshotSyncAvailable" class="text-[11px] text-amber-600 dark:text-amber-400">
                未绑定 KV，当前仅本机保存
              </span>
              <button
                type="button"
                x-show="localSnapshots.length > 0"
                x-on:click="clearLocalSnapshots()"
                class="px-2 py-1 rounded-md text-[11px] text-slate-500 dark:text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors"
              >
                清空本机记录
              </button>
              <button
                type="button"
                x-on:click="loadSyncedSnapshots(true)"
                x-bind:disabled="snapshotLoading"
                class="px-2 py-1 rounded-md text-[11px] bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 transition-colors flex items-center gap-1"
              >
                <i class="fas fa-arrows-rotate text-[10px]" x-bind:class="snapshotLoading ? 'fa-spin' : ''"></i>
                <span>刷新</span>
              </button>
            </div>
          </div>

          <div class="flex-1 overflow-y-auto thin-scroll p-5 space-y-5">
            <div x-show="getSnapshotDateGroups().length === 0" class="py-12 text-center space-y-2">
              <div class="w-11 h-11 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-400 flex items-center justify-center mx-auto">
                <i class="fas fa-clock-rotate-left text-base"></i>
              </div>
              <p class="text-xs font-medium text-slate-600 dark:text-slate-300">暂无操作历史</p>
              <p class="text-[11px] text-slate-400 dark:text-slate-500">
                点击底部「生成订阅」后将自动压缩并同步历史到后端；点击「节点体检」仅记录在本机。
              </p>
            </div>

            <template x-for="group in getSnapshotDateGroups()" x-bind:key="group.dateKey">
              <div class="space-y-2">
                <div class="flex items-center gap-2">
                  <span class="text-xs font-mono font-semibold text-slate-700 dark:text-slate-200" x-text="group.dateKey"></span>
                  <span class="text-[11px] text-slate-400 font-mono tabular-nums" x-text="group.items.length + ' 条'"></span>
                  <div class="h-px flex-1 bg-slate-200/70 dark:bg-slate-800"></div>
                </div>

                <div class="space-y-2">
                  <template x-for="snap in group.items" x-bind:key="snap.id">
                    <div
                      class="p-3 rounded-xl border transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      x-bind:class="activeSnapshot?.id === snap.id ? 'border-amber-400 dark:border-amber-600 bg-amber-50/70 dark:bg-amber-950/35' : 'border-slate-200/80 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-900/40 hover:border-slate-300 dark:hover:border-slate-700'"
                    >
                      <div class="min-w-0 space-y-1">
                        <div class="flex flex-wrap items-center gap-1.5">
                          <span class="font-mono text-xs font-semibold text-slate-800 dark:text-slate-100 tabular-nums" x-text="formatSnapshotTime(snap.createdAt)"></span>
                          <span
                            class="px-1.5 py-0.5 rounded text-[10px] font-semibold border"
                            x-bind:class="snap.scope === 'synced' ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200/80 dark:border-emerald-800/70' : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'"
                            x-text="snap.scope === 'synced' ? '已同步 · 订阅历史' : (snap.kind === 'convert' ? '本机 · 订阅历史' : '本机 · 体检历史')"
                          ></span>
                          <span
                            x-show="snap.shortened && snap.shortCode"
                            class="px-1.5 py-0.5 rounded text-[10px] font-mono bg-primary-50 dark:bg-primary-950/60 text-primary-700 dark:text-primary-300 border border-primary-200/70 dark:border-primary-800/60"
                            x-text="'短链: ' + snap.shortCode"
                          ></span>
                          <span
                            x-show="activeSnapshot?.id === snap.id"
                            class="px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-500 text-white"
                          >
                            当前已还原
                          </span>
                        </div>
                        <div class="text-xs text-slate-600 dark:text-slate-300 truncate" x-text="snap.summary || (snap.clashMode === 'inline' ? '纯净节点池' : '自定义订阅')"></div>
                        <div class="flex flex-wrap items-center gap-2 text-[10px] font-mono text-slate-400 dark:text-slate-500">
                          <span x-text="formatSnapshotCompression(snap)"></span>
                          <span x-show="snap.linkTargets && snap.linkTargets.length > 0" x-text="'目标: ' + (snap.linkTargets || []).join('/')"></span>
                        </div>
                      </div>

                      <div class="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          x-on:click="previewSnapshotDiff(snap)"
                          class="px-2.5 py-1.5 rounded-lg text-xs font-medium bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200/80 dark:border-slate-700 hover:border-primary-400 hover:text-primary-600 dark:hover:text-primary-400 transition-colors flex items-center gap-1"
                          title="只读预览当前工作区与该历史记录的差异"
                        >
                          <i class="fas fa-code-compare text-[10px]"></i>
                          <span>对比</span>
                        </button>
                        <button
                          type="button"
                          x-on:click="requestRestoreSnapshot(snap)"
                          class="px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors flex items-center gap-1.5"
                          x-bind:class="activeSnapshot?.id === snap.id ? 'bg-amber-600 hover:bg-amber-500 text-white' : 'bg-slate-900 hover:bg-slate-800 dark:bg-primary-600 dark:hover:bg-primary-500 text-white'"
                        >
                          <i class="fas fa-rotate-left text-[10px]"></i>
                          <span x-text="activeSnapshot?.id === snap.id ? '重新还原' : '还原记录'"></span>
                        </button>
                        <button
                          type="button"
                          x-on:click="deleteSnapshot(snap)"
                          class="px-2.5 py-1.5 rounded-lg text-xs text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors"
                          title="删除此条历史"
                        >
                          <i class="fas fa-trash-can text-[11px]"></i>
                        </button>
                      </div>
                    </div>
                  </template>
                </div>
              </div>
            </template>
          </div>
        </div>
      </div>

      {/* Read-Only Diff Comparison Preview Modal (Protects Unsaved Base Config & Workspace Drafts) */}
      <div
        id="workspace-diff-modal"
        x-cloak
        x-show="diffModalOpen"
        {...{ 'x-on:keydown.escape.window': 'closeDiffModal()' }}
        class="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-slate-950/65 backdrop-blur-xs"
      >
        <div
          {...{ 'x-on:click.outside': 'closeDiffModal()' }}
          class="bg-white dark:bg-[#111726] border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl max-w-3xl w-full max-h-[86vh] flex flex-col overflow-hidden text-left"
        >
          <div class="px-5 py-3.5 border-b border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-3">
            <div class="flex items-center gap-2.5 min-w-0">
              <span class="w-8 h-8 rounded-xl bg-primary-50 dark:bg-primary-950/70 text-primary-600 dark:text-primary-400 border border-primary-200/70 dark:border-primary-800/60 flex items-center justify-center shrink-0">
                <i class="fas fa-code-compare text-xs"></i>
              </span>
              <div class="min-w-0">
                <h3 class="text-sm font-semibold text-slate-900 dark:text-white truncate" x-text="diffModalTitle || '只读差异对比预览'"></h3>
                <p class="text-[11px] text-slate-500 dark:text-slate-400 truncate" x-text="diffModalSubtitle"></p>
              </div>
            </div>
            <button type="button" x-on:click="closeDiffModal()" class="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-1 shrink-0">
              <i class="fas fa-times text-sm"></i>
            </button>
          </div>

          <div class="flex-1 overflow-y-auto thin-scroll p-5 space-y-4 text-xs">
            <div
              x-show="!diffInputSection?.hasChanges && !diffBaseConfigSection?.hasChanges && (!diffPolicyChanges || diffPolicyChanges.length === 0)"
              class="py-8 text-center text-slate-500 dark:text-slate-400 space-y-1.5"
            >
              <i class="fas fa-circle-check text-emerald-500 text-lg"></i>
              <p class="font-medium text-slate-700 dark:text-slate-200">两侧内容完全一致，无任何差异</p>
            </div>

            {/* Policy & Parameter Differences */}
            <div x-show="diffPolicyChanges && diffPolicyChanges.length > 0" class="space-y-2">
              <div class="flex items-center justify-between">
                <span class="font-semibold text-slate-800 dark:text-slate-100">策略与参数变更</span>
                <span class="px-2 py-0.5 rounded-full text-[11px] font-mono bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200/70 dark:border-amber-800/60" x-text="(diffPolicyChanges?.length || 0) + ' 项变更'"></span>
              </div>
              <div class="rounded-xl border border-slate-200/80 dark:border-slate-800 overflow-hidden divide-y divide-slate-100 dark:divide-slate-800/80">
                <template x-for="chg in (diffPolicyChanges || [])" x-bind:key="chg.label">
                  <div class="px-3 py-2 bg-slate-50/60 dark:bg-slate-900/50 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
                    <span class="font-medium text-slate-700 dark:text-slate-300 shrink-0" x-text="chg.label"></span>
                    <div class="flex flex-wrap items-center gap-1.5 font-mono text-[11px] min-w-0">
                      <span class="px-1.5 py-0.5 rounded bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 line-through truncate max-w-[220px]" x-text="chg.before"></span>
                      <i class="fas fa-arrow-right text-[10px] text-slate-400"></i>
                      <span class="px-1.5 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 font-semibold truncate max-w-[240px]" x-text="chg.after"></span>
                    </div>
                  </div>
                </template>
              </div>
            </div>

            {/* Input Sources Line Diff */}
            <div x-show="diffInputSection && diffInputSection.hasChanges" class="space-y-2">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <span class="font-semibold text-slate-800 dark:text-slate-100" x-text="diffInputSection?.title || '输入源行级差异'"></span>
                <div class="flex items-center gap-1.5 font-mono text-[11px]">
                  <span class="px-2 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300" x-text="'+' + (diffInputSection?.addedCount || 0) + ' 新增'"></span>
                  <span class="px-2 py-0.5 rounded bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300" x-text="'-' + (diffInputSection?.removedCount || 0) + ' 移除'"></span>
                </div>
              </div>
              <div class="max-h-72 overflow-auto thin-scroll rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50 dark:bg-[#070b12] font-mono text-[11px]">
                <template x-for="(row, rIdx) in (diffInputSection?.rows || [])" x-bind:key="rIdx">
                  <div
                    class="px-2.5 py-0.5 flex items-start gap-2 leading-relaxed"
                    x-bind:class="row.type === 'add' ? 'bg-emerald-50/90 dark:bg-emerald-950/45 text-emerald-900 dark:text-emerald-200' : (row.type === 'del' ? 'bg-rose-50/90 dark:bg-rose-950/45 text-rose-900 dark:text-rose-200' : (row.type === 'skip' ? 'bg-slate-200/60 dark:bg-slate-800/70 text-slate-500 dark:text-slate-400 italic justify-center py-1' : 'text-slate-600 dark:text-slate-300'))"
                  >
                    <span x-show="row.type !== 'skip'" class="select-none w-4 shrink-0 font-bold text-center" x-text="row.type === 'add' ? '+' : (row.type === 'del' ? '-' : ' ')"></span>
                    <span x-show="row.type !== 'skip'" class="select-none w-14 shrink-0 text-right opacity-55 tabular-nums" x-text="(row.oldLine || '·') + '/' + (row.newLine || '·')"></span>
                    <span class="whitespace-pre-wrap break-all flex-1" x-text="row.text"></span>
                  </div>
                </template>
              </div>
            </div>

            {/* Base Config Template Line Diff */}
            <div x-show="diffBaseConfigSection && diffBaseConfigSection.hasChanges" class="space-y-2">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <span class="font-semibold text-slate-800 dark:text-slate-100" x-text="diffBaseConfigSection?.title || '底包模板行级差异'"></span>
                <div class="flex items-center gap-1.5 font-mono text-[11px]">
                  <span class="px-2 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300" x-text="'+' + (diffBaseConfigSection?.addedCount || 0) + ' 新增'"></span>
                  <span class="px-2 py-0.5 rounded bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300" x-text="'-' + (diffBaseConfigSection?.removedCount || 0) + ' 移除'"></span>
                </div>
              </div>
              <div class="max-h-72 overflow-auto thin-scroll rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50 dark:bg-[#070b12] font-mono text-[11px]">
                <template x-for="(row, bIdx) in (diffBaseConfigSection?.rows || [])" x-bind:key="bIdx">
                  <div
                    class="px-2.5 py-0.5 flex items-start gap-2 leading-relaxed"
                    x-bind:class="row.type === 'add' ? 'bg-emerald-50/90 dark:bg-emerald-950/45 text-emerald-900 dark:text-emerald-200' : (row.type === 'del' ? 'bg-rose-50/90 dark:bg-rose-950/45 text-rose-900 dark:text-rose-200' : (row.type === 'skip' ? 'bg-slate-200/60 dark:bg-slate-800/70 text-slate-500 dark:text-slate-400 italic justify-center py-1' : 'text-slate-600 dark:text-slate-300'))"
                  >
                    <span x-show="row.type !== 'skip'" class="select-none w-4 shrink-0 font-bold text-center" x-text="row.type === 'add' ? '+' : (row.type === 'del' ? '-' : ' ')"></span>
                    <span x-show="row.type !== 'skip'" class="select-none w-14 shrink-0 text-right opacity-55 tabular-nums" x-text="(row.oldLine || '·') + '/' + (row.newLine || '·')"></span>
                    <span class="whitespace-pre-wrap break-all flex-1" x-text="row.text"></span>
                  </div>
                </template>
              </div>
            </div>
          </div>

          <div class="px-5 py-3.5 border-t border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 flex items-center justify-end gap-2.5">
            <button
              type="button"
              x-on:click="closeDiffModal()"
              class="px-3.5 py-1.5 rounded-xl text-xs font-medium bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors"
            >
              取消（保留当前草稿）
            </button>
            <button
              type="button"
              x-show="Boolean(diffModalConfirmLabel)"
              x-on:click="confirmDiffApply()"
              class="px-4 py-1.5 rounded-xl text-xs font-semibold bg-primary-600 hover:bg-primary-500 text-white shadow-xs transition-colors flex items-center gap-1.5"
            >
              <i class="fas fa-check text-[10px]"></i>
              <span x-text="diffModalConfirmLabel"></span>
            </button>
          </div>
        </div>
      </div>

      <script dangerouslySetInnerHTML={{ __html: scriptContent }} />
    </div>
  );
};
