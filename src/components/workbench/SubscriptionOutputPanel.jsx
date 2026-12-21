/** @jsxRuntime automatic */
/** @jsxImportSource hono/jsx */
import { LINK_FIELDS, EXTENDED_LINK_FIELDS } from './workbenchConstants.js';

export const BottomSubmitBar = ({ t, isEn }) => (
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
            class="w-full sm:w-auto py-3 sm:py-2.5 px-6 rounded-xl text-xs sm:text-sm font-semibold text-white shadow-sm transition-colors flex items-center justify-center gap-2 shrink-0 disabled:opacity-60"
            x-bind:class="linksStale ? 'bg-amber-600 hover:bg-amber-500' : 'bg-slate-900 hover:bg-slate-800 dark:bg-primary-600 dark:hover:bg-primary-500'"
          >
            <i class="fas text-xs" x-bind:class="loading ? 'fa-spinner fa-spin' : 'fa-bolt'"></i>
            <span x-text="loading ? processingText : convertText">{t('convert')}</span>
          </button>
        </section>
);

export const SubscriptionOutputPanel = ({ t, isEn }) => (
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
              <div class="flex-1 flex flex-wrap sm:flex-nowrap items-center gap-2">
                <span class="text-xs font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap">{t('customShortCode')}:</span>
                <div class="flex items-center gap-1.5 w-full sm:w-auto sm:flex-1">
                  <input
                    type="text"
                    x-model="customShortCode"
                    placeholder="留空自动生成或复用随机安全短码（私有模式须 24–128 位）"
                    class="flex-1 min-w-0 px-3 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/90 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-primary-500/25 focus:border-primary-500"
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
              </div>
              <div class="flex items-center gap-2 shrink-0 w-full sm:w-auto">
                <button
                  type="button"
                  x-show="shortenedLinks || (customShortCode && customShortCode.trim())"
                  x-on:click="rotateShortCode()"
                  x-bind:disabled="rotatingShortCode || shortening"
                  class="flex-1 sm:flex-none justify-center px-3 py-2 sm:py-1.5 rounded-lg text-xs font-medium bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-300 border border-rose-200/80 dark:border-rose-800/60 hover:bg-rose-100 dark:hover:bg-rose-900/50 transition-colors flex items-center gap-1 whitespace-nowrap"
                  title="立即在后台销毁旧短码并换发全新随机短链（防旧链接外泄）"
                >
                  <i class="fas fa-rotate text-[10px]" x-bind:class="rotatingShortCode ? 'fa-spin' : ''"></i>
                  <span x-text="rotatingShortCode ? '轮换中…' : '轮换短码'"></span>
                </button>
                <button
                  type="button"
                  x-on:click="shortenedLinks ? shortenedLinks = null : shortenLinks()"
                  x-bind:disabled="!shortenedLinks && shortening"
                  class="flex-1 sm:flex-none px-4 py-2 sm:py-1.5 rounded-lg text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 shrink-0"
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
);
