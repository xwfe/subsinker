/** @jsxRuntime automatic */
/** @jsxImportSource hono/jsx */

export const WorkbenchHeaderAndBanners = ({ t, isEn, resolvedAppName, resolvedSubtitle }) => (
  <>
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
        class="fixed top-15 sm:top-16 inset-x-3 sm:left-auto sm:right-6 z-50 sm:max-w-sm"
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
            class="fas text-xs shrink-0"
            x-bind:class="{
              'fa-info-circle text-sky-400': toastType === 'info',
              'fa-check-circle text-emerald-400': toastType === 'success',
              'fa-exclamation-circle text-red-400': toastType === 'error'
            }"
          ></i>
          <span class="flex-1" x-text="toastMessage"></span>
          <button
            type="button"
            x-show="Boolean(toastActionLabel)"
            x-on:click="triggerToastAction()"
            class="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-white/15 hover:bg-white/25 text-white border border-white/25 transition-colors shrink-0"
            x-text="toastActionLabel"
          ></button>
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
        <div class="flex items-center gap-2 shrink-0 w-full sm:w-auto">
          <button
            type="button"
            x-on:click="(previewData?.nodeCount && !previewData?.isScopedPreview) ? importFromAggregatorToConverter() : switchWorkspace('converter')"
            class="px-3 py-2 rounded-xl border border-slate-200/90 dark:border-slate-700/80 bg-white dark:bg-[#111726] text-slate-600 dark:text-slate-300 hover:text-primary-600 dark:hover:text-primary-400 hover:border-primary-300 dark:hover:border-primary-700 text-xs font-medium transition-colors flex items-center justify-center gap-1.5 shadow-2xs shrink-0"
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
            class="flex-1 sm:flex-none justify-center px-3.5 py-2 rounded-xl border text-xs font-semibold transition-colors flex items-center gap-2 shadow-2xs disabled:opacity-60"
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
  </>
);
