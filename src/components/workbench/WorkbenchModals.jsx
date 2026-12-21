/** @jsxRuntime automatic */
/** @jsxImportSource hono/jsx */

export const WorkbenchModals = ({ t }) => (
  <>
      {/* Enhanced Multi-Mode QR Code Modal (Bottom-Sheet on Mobile, Centered Card on sm+) */}
      <div
        x-cloak
        x-show="qrModalOpen"
        {...{ 'x-on:keydown.escape.window': 'qrModalOpen = false' }}
        class="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/60 backdrop-blur-xs"
      >
        <div
          {...{ 'x-on:click.outside': 'qrModalOpen = false' }}
          class="bg-white dark:bg-[#111726] border border-slate-200 dark:border-slate-800 rounded-t-2xl sm:rounded-2xl shadow-xl sm:max-w-sm w-full max-h-[88dvh] overflow-y-auto p-4 sm:p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:pb-5 text-center space-y-3.5"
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

          <div x-show="qrModalIsSingleNode && qrModalNodeList.length > 1" class="flex items-center justify-between gap-2 px-2 py-1 rounded-xl bg-slate-100 dark:bg-slate-800/90 text-xs">
            <button
              type="button"
              x-on:click="stepQrModalNode(-1)"
              class="px-2 py-0.5 rounded-lg bg-white dark:bg-slate-700 text-slate-700 dark:text-slate-200 hover:text-primary-600 dark:hover:text-primary-400 font-medium transition-colors"
            >
              ‹ 上一节点
            </button>
            <span class="font-mono text-[11px] text-slate-600 dark:text-slate-300 tabular-nums" x-text="(qrModalNodeIndex + 1) + ' / ' + qrModalNodeList.length"></span>
            <button
              type="button"
              x-on:click="stepQrModalNode(1)"
              class="px-2 py-0.5 rounded-lg bg-white dark:bg-slate-700 text-slate-700 dark:text-slate-200 hover:text-primary-600 dark:hover:text-primary-400 font-medium transition-colors"
            >
              下一节点 ›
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
              class="flex-1 py-2 sm:py-1.5 px-3 rounded-lg text-xs font-medium bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
              x-text="qrModalIsSingleNode ? '复制节点链接' : '复制链接'"
            ></button>
            <button
              type="button"
              x-on:click="downloadQrSvg()"
              class="flex-1 py-2 sm:py-1.5 px-3 rounded-lg text-xs font-medium bg-primary-50 dark:bg-primary-950/60 text-primary-700 dark:text-primary-300 border border-primary-200/70 dark:border-primary-800/60 hover:bg-primary-100 transition-colors"
            >
              下载 SVG
            </button>
          </div>
        </div>
      </div>

      {/* Operation History Modal (Bottom-Sheet on Mobile, Centered Card on sm+) */}
      <div
        id="operation-history-modal"
        x-cloak
        x-show="snapshotDrawerOpen"
        {...{ 'x-on:keydown.escape.window': 'snapshotDrawerOpen = false' }}
        class="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/60 backdrop-blur-xs"
      >
        <div
          {...{ 'x-on:click.outside': 'snapshotDrawerOpen = false' }}
          class="bg-white dark:bg-[#111726] border border-slate-200 dark:border-slate-800 rounded-t-2xl sm:rounded-2xl shadow-xl sm:max-w-2xl w-full max-h-[88dvh] sm:max-h-[85vh] flex flex-col overflow-hidden text-left pb-[env(safe-area-inset-bottom,0px)] sm:pb-0"
        >
          <div class="px-4 sm:px-5 py-3.5 sm:py-4 border-b border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-3">
            <div class="flex items-center gap-2.5 min-w-0">
              <span class="w-8 h-8 rounded-xl bg-amber-50 dark:bg-amber-950/70 text-amber-600 dark:text-amber-400 border border-amber-200/70 dark:border-amber-800/60 flex items-center justify-center shrink-0">
                <i class="fas fa-clock-rotate-left text-xs"></i>
              </span>
              <div class="min-w-0">
                <h3 class="text-sm font-semibold text-slate-900 dark:text-white">操作历史（按时间倒序）</h3>
                <p class="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2">
                  仅生成最终订阅链接才同步后端 KV（Gzip 压缩，相同订阅链接自动去重不重复占用空间）；节点体检仅保存在本机。
                </p>
              </div>
            </div>
            <button type="button" x-on:click="snapshotDrawerOpen = false" class="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-1.5 shrink-0">
              <i class="fas fa-times text-sm"></i>
            </button>
          </div>

          <div class="px-4 sm:px-5 py-2.5 border-b border-slate-200/70 dark:border-slate-800/80 bg-slate-50/70 dark:bg-slate-900/40 flex flex-wrap items-center justify-between gap-2">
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

          <div class="flex-1 overflow-y-auto thin-scroll p-3.5 sm:p-5 space-y-4 sm:space-y-5">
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

                      <div class="flex items-center justify-end gap-1.5 shrink-0 w-full sm:w-auto">
                        <button
                          type="button"
                          x-on:click="previewSnapshotDiff(snap)"
                          class="flex-1 sm:flex-none justify-center px-2.5 py-1.5 rounded-lg text-xs font-medium bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200/80 dark:border-slate-700 hover:border-primary-400 hover:text-primary-600 dark:hover:text-primary-400 transition-colors flex items-center gap-1"
                          title="只读预览当前工作区与该历史记录的差异"
                        >
                          <i class="fas fa-code-compare text-[10px]"></i>
                          <span>对比</span>
                        </button>
                        <button
                          type="button"
                          x-on:click="requestRestoreSnapshot(snap)"
                          class="flex-1 sm:flex-none justify-center px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors flex items-center gap-1.5"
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

      {/* Read-Only Diff Comparison Preview Modal (Bottom-Sheet on Mobile, Centered Card on sm+) */}
      <div
        id="workspace-diff-modal"
        x-cloak
        x-show="diffModalOpen"
        {...{ 'x-on:keydown.escape.window': 'closeDiffModal()' }}
        class="fixed inset-0 z-[60] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/65 backdrop-blur-xs"
      >
        <div
          {...{ 'x-on:click.outside': 'closeDiffModal()' }}
          class="bg-white dark:bg-[#111726] border border-slate-200 dark:border-slate-800 rounded-t-2xl sm:rounded-2xl shadow-2xl sm:max-w-3xl w-full max-h-[88dvh] sm:max-h-[86vh] flex flex-col overflow-hidden text-left pb-[env(safe-area-inset-bottom,0px)] sm:pb-0"
        >
          <div class="px-4 sm:px-5 py-3.5 border-b border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-3">
            <div class="flex items-center gap-2.5 min-w-0">
              <span class="w-8 h-8 rounded-xl bg-primary-50 dark:bg-primary-950/70 text-primary-600 dark:text-primary-400 border border-primary-200/70 dark:border-primary-800/60 flex items-center justify-center shrink-0">
                <i class="fas fa-code-compare text-xs"></i>
              </span>
              <div class="min-w-0">
                <h3 class="text-sm font-semibold text-slate-900 dark:text-white truncate" x-text="diffModalTitle || '只读差异对比预览'"></h3>
                <p class="text-[11px] text-slate-500 dark:text-slate-400 truncate" x-text="diffModalSubtitle"></p>
              </div>
            </div>
            <button type="button" x-on:click="closeDiffModal()" class="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-1.5 shrink-0">
              <i class="fas fa-times text-sm"></i>
            </button>
          </div>

          <div class="flex-1 overflow-y-auto thin-scroll p-3.5 sm:p-5 space-y-4 text-xs">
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

          <div class="px-4 sm:px-5 py-3.5 border-t border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 flex items-center justify-end gap-2 sm:gap-2.5">
            <button
              type="button"
              x-on:click="closeDiffModal()"
              class="flex-1 sm:flex-none justify-center px-3.5 py-2 sm:py-1.5 rounded-xl text-xs font-medium bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors inline-flex items-center"
            >
              取消（保留当前草稿）
            </button>
            <button
              type="button"
              x-show="Boolean(diffModalConfirmLabel)"
              x-on:click="confirmDiffApply()"
              class="flex-1 sm:flex-none justify-center px-4 py-2 sm:py-1.5 rounded-xl text-xs font-semibold bg-primary-600 hover:bg-primary-500 text-white shadow-xs transition-colors flex items-center gap-1.5"
            >
              <i class="fas fa-check text-[10px]"></i>
              <span x-text="diffModalConfirmLabel"></span>
            </button>
          </div>
        </div>
      </div>
  </>
);
