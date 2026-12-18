/** @jsxRuntime automatic */
/** @jsxImportSource hono/jsx */
import { APP_NAME } from '../constants.js';

export const Navbar = ({ t, lang = 'zh-CN', privateMode = false }) => {
    const nextLang = lang === 'zh-CN' ? 'en-US' : 'zh-CN';
    const nextLangLabel = lang === 'zh-CN' ? 'EN' : '中文';
    const isEn = lang === 'en-US';
    const historyLabel = isEn ? 'History' : '操作历史';
    const logoutLabel = isEn ? 'Sign Out' : '退出';

    return (
        <nav class="fixed top-0 inset-x-0 h-14 bg-white/80 dark:bg-[#090d16]/80 backdrop-blur-xl border-b border-slate-200/70 dark:border-slate-800/80 z-50">
            <div class="max-w-5xl mx-auto px-4 sm:px-6 h-full flex items-center justify-between gap-3">
                <a href="/" class="flex items-center gap-2.5 text-sm font-semibold text-slate-900 dark:text-white hover:opacity-85 transition-opacity shrink-0">
                    <span class="w-7 h-7 rounded-lg bg-slate-900 dark:bg-white/10 border border-slate-800 dark:border-white/10 flex items-center justify-center shadow-sm">
                        <img src="/favicon.ico" alt={`${APP_NAME} logo`} class="w-4 h-4" />
                    </span>
                    <span class="tracking-tight text-base font-semibold">{APP_NAME}</span>
                </a>

                <div class="flex items-center gap-1.5 sm:gap-2">
                    <button
                        type="button"
                        x-on:click="openHistory()"
                        class="px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors flex items-center gap-1.5"
                        x-bind:class="historyRestored
                            ? 'border-amber-400 dark:border-amber-600 text-amber-800 dark:text-amber-300 bg-amber-50/90 dark:bg-amber-950/50'
                            : 'bg-white/90 dark:bg-slate-800/70 text-slate-700 dark:text-slate-200 border-slate-200/90 dark:border-slate-700/80 hover:bg-slate-100 dark:hover:bg-slate-800'"
                        title={isEn ? 'View or restore operation history' : '查看或还原历史订阅与节点体检记录'}
                    >
                        <i class="fas fa-clock-rotate-left text-[11px]"></i>
                        <span>{historyLabel}</span>
                        <span
                            x-cloak
                            x-show="historyCount > 0"
                            class="px-1.5 py-0.2 rounded-full text-[10px] font-mono tabular-nums bg-slate-100 dark:bg-slate-900 text-slate-600 dark:text-slate-300"
                            x-text="historyCount"
                        ></span>
                    </button>

                    <a
                        href={`/?lang=${nextLang}`}
                        class="px-2 py-1.5 text-[11px] font-mono font-medium text-slate-500 dark:text-slate-400 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800/80 hover:text-slate-900 dark:hover:text-white transition-colors"
                        title={isEn ? 'Switch Language' : '切换界面语言'}
                    >
                        {nextLangLabel}
                    </a>

                    <button
                        type="button"
                        class="w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-white dark:hover:bg-slate-800/80 transition-colors"
                        x-on:click="toggleDarkMode()"
                        aria-label={t('toggleTheme')}
                    >
                        <i class="fas text-xs" x-bind:class="darkMode ? 'fa-sun' : 'fa-moon'"></i>
                    </button>

                    {privateMode ? (
                        <button
                            type="button"
                            class="px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 border border-slate-200/80 dark:border-slate-700/80 hover:text-red-600 hover:border-red-200 hover:bg-red-50 dark:hover:text-red-400 dark:hover:border-red-900/70 dark:hover:bg-red-950/40 rounded-lg transition-colors flex items-center gap-1.5"
                            onclick="fetch('/auth/logout',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'}).finally(function(){window.location.reload();})"
                            title={logoutLabel}
                        >
                            <i class="fas fa-arrow-right-from-bracket text-[11px]"></i>
                            <span>{logoutLabel}</span>
                        </button>
                    ) : null}
                </div>
            </div>
        </nav>
    );
};
