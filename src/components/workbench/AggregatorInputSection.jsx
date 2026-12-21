/** @jsxRuntime automatic */
/** @jsxImportSource hono/jsx */
import { TextareaWithActions } from '../TextareaWithActions.jsx';
import { SUPPORTED_PROTOCOL_TAGS } from './workbenchConstants.js';

export const AggregatorInputEditor = ({ t, isEn }) => (
  <>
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
            textareaClass="max-sm:h-[256px] max-sm:min-h-[236px] h-[402px] min-h-[402px]"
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

              <div class="grid grid-cols-2 sm:inline-flex w-full sm:w-auto bg-slate-100 dark:bg-slate-800/90 rounded-xl p-1 border border-slate-200/70 dark:border-slate-700/70 shrink-0 self-start">
                <button
                  type="button"
                  x-on:click="clashMode = 'inline'"
                  x-bind:class="clashMode === 'inline'
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs font-semibold'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 font-medium'"
                  class="px-3 py-1.5 rounded-lg text-xs transition-all flex items-center justify-center gap-1.5"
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
                  class="px-3 py-1.5 rounded-lg text-xs transition-all flex items-center justify-center gap-1.5"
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
  </>
);

export const HubPolicySummaryStrip = ({ isEn }) => (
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
            class="w-full sm:w-auto justify-center px-3 py-1.5 rounded-xl text-xs font-semibold text-primary-600 dark:text-primary-400 bg-primary-50/80 dark:bg-primary-950/50 border border-primary-200/70 dark:border-primary-800/60 hover:bg-primary-100/80 dark:hover:bg-primary-900/50 transition-colors flex items-center gap-1.5 shrink-0"
          >
            <span>{isEn ? 'Customize Rules & Base' : '调整规则与底包'}</span>
            <i class="fas fa-arrow-right text-[10px]"></i>
          </button>
        </div>
);
