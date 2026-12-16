/** @jsxRuntime automatic */
/** @jsxImportSource hono/jsx */
import { APP_VERSION, GITHUB_REPO, GITHUB_API_RELEASES, DOCS_URL } from '../constants.js';

export const UpdateChecker = ({ t }) => {
    const tr = typeof t === 'function' ? t : (k) => k;
    const xData = `updateChecker('${APP_VERSION}', '${GITHUB_API_RELEASES}')`;
    const releaseUrl = `${GITHUB_REPO}/releases/latest`;
    const updateGuideUrl = DOCS_URL;

    return (
        <div
            x-data={xData}
            x-show="showUpdateToast"
            x-cloak
            x-transition:enter="transition ease-out duration-300"
            x-transition:enter-start="opacity-0 translate-y-2"
            x-transition:enter-end="opacity-100 translate-y-0"
            x-transition:leave="transition ease-in duration-200"
            x-transition:leave-start="opacity-100 translate-y-0"
            x-transition:leave-end="opacity-0 translate-y-2"
            class="fixed bottom-6 right-6 z-50 max-w-sm"
        >
            <div class="bg-white dark:bg-slate-800/95 backdrop-blur-md border border-slate-200 dark:border-slate-700 rounded-xl shadow-lg p-4 ring-1 ring-black/5">
                <div class="flex items-start gap-3">
                    <div class="flex-shrink-0 pt-0.5">
                        <i class="fas fa-arrow-up text-primary-500"></i>
                    </div>
                    <div class="flex-1 min-w-0">
                        <h4 class="text-sm font-medium text-slate-900 dark:text-slate-100 flex items-center gap-2">
                            <span>{tr('newVersionAvailable')}</span>
                            <span class="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-primary-50 dark:bg-primary-900/30 text-primary-600 dark:text-primary-400 border border-primary-100 dark:border-primary-800" x-text="'v' + latestVersion"></span>
                        </h4>
                        <div class="mt-3 flex items-center gap-3 flex-wrap">
                            <a
                                href={releaseUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                class="text-xs font-medium text-primary-600 dark:text-primary-400 hover:text-primary-700 dark:hover:text-primary-300 transition-colors"
                            >
                                <span>{tr('viewRelease')}</span>
                            </a>
                            <div class="w-px h-3 bg-slate-200 dark:bg-slate-700"></div>
                            <button
                                type="button"
                                x-on:click="dismissUpdate()"
                                class="text-xs font-medium text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200 transition-colors"
                            >
                                <span>{tr('later')}</span>
                            </button>
                            <div class="w-px h-3 bg-slate-200 dark:bg-slate-700"></div>
                            <a
                                href={updateGuideUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                class="text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 transition-colors flex items-center gap-1"
                            >
                                <i class="fas fa-book text-xs"></i>
                                <span>{tr('updateGuide')}</span>
                            </a>
                        </div>
                    </div>
                    <button
                        type="button"
                        x-on:click="dismissUpdate()"
                        class="flex-shrink-0 text-slate-400 hover:text-slate-500 dark:hover:text-slate-300 transition-colors"
                        aria-label="Close"
                    >
                        <i class="fas fa-times text-xs"></i>
                    </button>
                </div>
            </div>
        </div>
    );
};
