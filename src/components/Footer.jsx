/** @jsxRuntime automatic */
/** @jsxImportSource hono/jsx */
import { APP_NAME, GITHUB_REPO, DOCS_URL, APP_VERSION } from '../constants.js';

export const Footer = ({ t, lang = 'zh-CN' } = {}) => {
    const currentYear = new Date().getFullYear();
    const docsLabel = t ? t('navDocs') : (lang === 'en-US' ? 'Docs' : '文档');
    const verTitle = lang === 'en-US' ? `Release v${APP_VERSION}` : `版本 v${APP_VERSION}`;

    return (
        <footer class="mt-auto py-6 border-t border-slate-200/70 dark:border-slate-800/80">
            <div class="max-w-5xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-400 dark:text-slate-500">
                <div class="flex items-center gap-2.5">
                    <span>© {currentYear} {APP_NAME}</span>
                    <span class="text-slate-300 dark:text-slate-700">·</span>
                    <a
                        href={`${GITHUB_REPO}/releases/tag/v${APP_VERSION}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        class="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800/80 text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 transition-colors font-mono text-[11px]"
                        title={verTitle}
                    >
                        v{APP_VERSION}
                    </a>
                </div>

                <div class="flex items-center gap-4">
                    <a
                        href={DOCS_URL}
                        target="_blank"
                        rel="noopener noreferrer"
                        class="hover:text-slate-700 dark:hover:text-slate-300 transition-colors flex items-center gap-1.5"
                        aria-label={docsLabel}
                    >
                        <i class="fas fa-book-open text-[11px] opacity-75"></i>
                        <span>{docsLabel}</span>
                    </a>
                    <a
                        href={GITHUB_REPO}
                        target="_blank"
                        rel="noopener noreferrer"
                        class="hover:text-slate-700 dark:hover:text-slate-300 transition-colors flex items-center gap-1.5"
                        aria-label="GitHub"
                    >
                        <i class="fab fa-github text-xs opacity-80"></i>
                        <span>GitHub</span>
                    </a>
                </div>
            </div>
        </footer>
    );
};
