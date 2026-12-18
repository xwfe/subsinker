/** @jsxRuntime automatic */
/** @jsxImportSource hono/jsx */
import { APP_NAME, GITHUB_REPO, DOCS_URL } from '../constants.js';

export const Navbar = ({ t, lang = 'zh-CN', privateMode = false }) => {
    const nextLang = lang === 'zh-CN' ? 'en-US' : 'zh-CN';
    const nextLangLabel = lang === 'zh-CN' ? 'EN' : '中文';
    const logoutLabel = lang === 'en-US' ? 'Sign Out' : '退出';

    return (
        <nav class="fixed top-0 inset-x-0 h-14 bg-white/75 dark:bg-[#090d16]/75 backdrop-blur-xl border-b border-slate-200/70 dark:border-slate-800/80 z-50">
            <div class="max-w-5xl mx-auto px-4 sm:px-6 h-full flex items-center justify-between">
                <a href="/" class="flex items-center gap-2.5 text-sm font-semibold text-slate-900 dark:text-white hover:opacity-85 transition-opacity">
                    <span class="w-7 h-7 rounded-lg bg-slate-900 dark:bg-white/10 border border-slate-800 dark:border-white/10 flex items-center justify-center shadow-sm">
                        <img src="/favicon.ico" alt={`${APP_NAME} logo`} class="w-4 h-4" />
                    </span>
                    <span class="tracking-tight text-base font-semibold">{APP_NAME}</span>
                </a>

                <div class="flex items-center gap-1.5">
                    <a
                        href={DOCS_URL}
                        target="_blank"
                        rel="noopener noreferrer"
                        class="px-3 py-1.5 text-slate-600 dark:text-slate-300 text-xs font-medium rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800/80 transition-colors flex items-center gap-1.5"
                    >
                        <i class="fas fa-book-open text-[11px] opacity-75"></i>
                        <span class="hidden sm:inline">{t('navDocs')}</span>
                    </a>
                    <a
                        href={GITHUB_REPO}
                        target="_blank"
                        rel="noopener noreferrer"
                        class="px-3 py-1.5 text-slate-600 dark:text-slate-300 text-xs font-medium rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800/80 transition-colors flex items-center gap-1.5"
                    >
                        <i class="fab fa-github text-xs opacity-80"></i>
                        <span class="hidden sm:inline">GitHub</span>
                    </a>
                    <div class="w-px h-4 bg-slate-200 dark:bg-slate-800 mx-0.5"></div>
                    <a
                        href={`/?lang=${nextLang}`}
                        class="px-2.5 py-1 text-[11px] font-mono font-medium text-slate-500 dark:text-slate-400 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800/80 hover:text-slate-900 dark:hover:text-white transition-colors"
                        title={lang === 'en-US' ? 'Switch Language' : '切换界面语言'}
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
                            class="px-2.5 py-1.5 text-xs font-medium text-slate-500 hover:text-rose-600 hover:bg-rose-50 dark:text-slate-400 dark:hover:text-rose-400 dark:hover:bg-rose-950/40 rounded-lg transition-colors flex items-center gap-1.5"
                            onclick="fetch('/auth/logout',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'}).finally(function(){window.location.reload();})"
                            title={logoutLabel}
                        >
                            <i class="fas fa-arrow-right-from-bracket text-xs"></i>
                            <span class="hidden sm:inline">{logoutLabel}</span>
                        </button>
                    ) : null}
                </div>
            </div>
        </nav>
    );
};
