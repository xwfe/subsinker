/** @jsxRuntime automatic */
/** @jsxImportSource hono/jsx */

export const SourcePolicyForm = () => (
  <>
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
  </>
);
