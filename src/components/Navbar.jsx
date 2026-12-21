/** @jsxRuntime automatic */
/** @jsxImportSource hono/jsx */
import { APP_NAME } from '../constants.js';

export const Navbar = ({ t, lang = 'zh-CN', privateMode = false }) => {
    const nextLang = lang === 'zh-CN' ? 'en-US' : 'zh-CN';
    const nextLangLabel = lang === 'zh-CN' ? 'EN' : '中文';
    const isEn = lang === 'en-US';
    const historyLabel = isEn ? 'History' : '操作历史';
    const passkeyLabel = isEn ? 'Passkey' : '通行密钥';
    const logoutLabel = isEn ? 'Sign Out' : '退出';

    const workspaceTabs = [
        {
            id: 'hub',
            href: '/',
            icon: 'fa-layer-group',
            label: isEn ? 'Aggregator' : '订阅聚合',
            shortLabel: isEn ? 'Hub' : '聚合',
            title: isEn ? 'Multi-source subscription aggregation, health check & shortlinks' : '多源订阅聚合、节点体检与固定短链分发'
        },
        {
            id: 'converter',
            href: '/converter',
            icon: 'fa-right-left',
            label: isEn ? 'Converter' : '格式互转',
            shortLabel: isEn ? 'Convert' : '互转',
            badge: isEn ? 'Local' : '离线',
            title: isEn ? '100% browser-local bidirectional proxy & config converter' : '100% 纯浏览器离线双向配置与节点链接实时互转（零请求）'
        },
        {
            id: 'rules',
            href: '/rules',
            icon: 'fa-sliders',
            label: isEn ? 'Rules & Base' : '规则与底包',
            shortLabel: isEn ? 'Rules' : '规则',
            title: isEn ? 'Global cleaning, routing rulesets, mirrors & base templates' : '全局拉取清洗、多端分流规则集、镜像源与底包模板定制'
        }
    ];

    return (
        <>
        <nav class="fixed top-0 inset-x-0 h-14 bg-white/88 dark:bg-[#090d16]/88 backdrop-blur-xl border-b border-slate-200/70 dark:border-slate-800/80 z-50">
            <div
                class="max-w-5xl mx-auto px-2.5 sm:px-6 h-full flex items-center justify-between gap-1.5 sm:gap-2 transition-[max-width] duration-200"
                x-bind:class="activeWorkspace === 'converter' ? 'max-w-7xl' : 'max-w-5xl'"
            >
                <a
                    href="/"
                    {...{ 'x-on:click.prevent': "selectWorkspace('hub')" }}
                    class="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white hover:opacity-85 transition-opacity shrink-0"
                >
                    <span class="w-7 h-7 rounded-lg bg-slate-900 dark:bg-white/10 border border-slate-800 dark:border-white/10 flex items-center justify-center shadow-sm">
                        <img src="/favicon.ico" alt={`${APP_NAME} logo`} class="w-4 h-4" />
                    </span>
                    <span class="tracking-tight text-base font-semibold hidden sm:inline">{APP_NAME}</span>
                </a>

                {/* Center Segmented Three-Workspace Capsule Switcher */}
                <div
                    id="workspace-capsule-nav"
                    role="tablist"
                    aria-label={isEn ? 'Workspaces' : '功能工作区切换'}
                    class="inline-flex items-center p-0.5 sm:p-1 rounded-xl bg-slate-100/95 dark:bg-slate-800/90 border border-slate-200/80 dark:border-slate-700/70 shadow-2xs min-w-0"
                >
                    {workspaceTabs.map((tab) => (
                        <a
                            key={tab.id}
                            href={tab.href}
                            role="tab"
                            title={tab.title}
                            {...{ 'x-on:click.prevent': `selectWorkspace('${tab.id}')` }}
                            x-bind:aria-selected={`activeWorkspace === '${tab.id}' ? 'true' : 'false'`}
                            x-bind:class={`activeWorkspace === '${tab.id}'
                                ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs font-semibold'
                                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white font-medium'`}
                            class="px-2 sm:px-3 py-1 rounded-lg text-xs transition-all flex items-center gap-1 sm:gap-1.5 whitespace-nowrap select-none"
                        >
                            <i class={`fas ${tab.icon} text-[10px] sm:text-[11px] opacity-80`}></i>
                            <span class="hidden sm:inline">{tab.label}</span>
                            <span class="sm:hidden">{tab.shortLabel}</span>
                            {tab.badge ? (
                                <span class="hidden md:inline-block px-1.5 py-0.2 rounded text-[10px] font-mono bg-emerald-50 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300 border border-emerald-200/60 dark:border-emerald-800/60">
                                    {tab.badge}
                                </span>
                            ) : null}
                            {tab.id === 'rules' ? (
                                <span
                                    x-cloak
                                    x-show="rulesBadgeCount > 0"
                                    class="px-1 sm:px-1.5 py-0.2 rounded-full text-[10px] font-mono tabular-nums bg-primary-50 dark:bg-primary-950/70 text-primary-700 dark:text-primary-300"
                                    x-text="rulesBadgeCount"
                                ></span>
                            ) : null}
                        </a>
                    ))}
                </div>

                <div class="flex items-center gap-1 sm:gap-2 shrink-0">
                    <button
                        type="button"
                        x-on:click="openHistory()"
                        class="h-7 sm:h-auto px-1.5 sm:px-2.5 sm:py-1.5 rounded-lg border text-xs font-medium transition-colors flex items-center justify-center gap-1 sm:gap-1.5"
                        x-bind:class="historyRestored
                            ? 'border-amber-400 dark:border-amber-600 text-amber-800 dark:text-amber-300 bg-amber-50/90 dark:bg-amber-950/50'
                            : 'bg-white/90 dark:bg-slate-800/70 text-slate-700 dark:text-slate-200 border-slate-200/90 dark:border-slate-700/80 hover:bg-slate-100 dark:hover:bg-slate-800'"
                        title={isEn ? 'View or restore operation history' : '查看或还原历史订阅与节点体检记录'}
                    >
                        <i class="fas fa-clock-rotate-left text-[11px]"></i>
                        <span class="hidden md:inline">{historyLabel}</span>
                        <span
                            x-cloak
                            x-show="historyCount > 0"
                            class="hidden sm:inline-block px-1.5 py-0.2 rounded-full text-[10px] font-mono tabular-nums bg-slate-100 dark:bg-slate-900 text-slate-600 dark:text-slate-300"
                            x-text="historyCount"
                        ></span>
                    </button>

                    <a
                        href={`/?lang=${nextLang}`}
                        class="h-7 sm:h-auto px-1.5 sm:px-2 sm:py-1.5 text-[11px] font-mono font-medium text-slate-500 dark:text-slate-400 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800/80 hover:text-slate-900 dark:hover:text-white transition-colors inline-flex items-center justify-center"
                        title={isEn ? 'Switch Language' : '切换界面语言'}
                    >
                        {nextLangLabel}
                    </a>

                    <button
                        type="button"
                        class="w-7 h-7 sm:w-8 sm:h-8 rounded-lg flex items-center justify-center text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-white dark:hover:bg-slate-800/80 transition-colors"
                        x-on:click="toggleDarkMode()"
                        aria-label={t('toggleTheme')}
                    >
                        <i class="fas text-xs" x-bind:class="darkMode ? 'fa-sun' : 'fa-moon'"></i>
                    </button>

                    {privateMode ? (
                        <button
                            id="navbar-passkey-btn"
                            type="button"
                            x-on:click="openPasskeyModal()"
                            class="w-7 h-7 sm:w-auto sm:h-auto sm:px-2.5 sm:py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 border border-slate-200/80 dark:border-slate-700/80 hover:text-primary-600 hover:border-primary-300 hover:bg-primary-50/70 dark:hover:border-primary-700 dark:hover:bg-primary-950/40 dark:hover:text-primary-300 rounded-lg transition-colors flex items-center justify-center gap-1.5"
                            title={isEn ? 'Manage WebAuthn Passkeys (Touch ID / Face ID / Windows Hello)' : '管理免密通行密钥 (Touch ID / Face ID / Windows Hello)'}
                        >
                            <i class="fas fa-fingerprint text-xs"></i>
                            <span class="hidden lg:inline">{passkeyLabel}</span>
                        </button>
                    ) : null}

                    {privateMode ? (
                        <button
                            type="button"
                            class="h-7 sm:h-auto px-2 sm:px-2.5 sm:py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 border border-slate-200/80 dark:border-slate-700/80 hover:text-red-600 hover:border-red-200 hover:bg-red-50 dark:hover:border-red-900/70 dark:hover:bg-red-950/40 dark:hover:text-red-400 rounded-lg transition-colors flex items-center justify-center gap-1"
                            onclick="fetch('/auth/logout',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'}).finally(function(){window.location.reload();})"
                            title={logoutLabel}
                        >
                            <span>{logoutLabel}</span>
                        </button>
                    ) : null}
                </div>
            </div>
        </nav>

        {privateMode ? (
            <div
                id="passkey-manage-modal"
                x-cloak
                x-show="passkeyModalOpen"
                {...{ 'x-on:keydown.escape.window': 'passkeyModalOpen = false' }}
                class="fixed inset-0 z-[60] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/60 backdrop-blur-xs"
            >
                <div
                    {...{ 'x-on:click.outside': 'passkeyModalOpen = false' }}
                    class="bg-white dark:bg-[#111726] border border-slate-200 dark:border-slate-800 rounded-t-2xl sm:rounded-2xl shadow-xl max-w-md w-full p-4 sm:p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:pb-5 space-y-4 text-left"
                >
                    <div class="flex items-center justify-between gap-2">
                        <div class="flex items-center gap-2.5">
                            <span class="w-8 h-8 rounded-xl bg-primary-50 dark:bg-primary-950/70 text-primary-600 dark:text-primary-400 border border-primary-200/70 dark:border-primary-800/60 flex items-center justify-center shrink-0">
                                <i class="fas fa-fingerprint text-sm"></i>
                            </span>
                            <div>
                                <h3 class="text-sm font-semibold text-slate-900 dark:text-white">通行密钥 (Passkey) 免密登录</h3>
                                <p class="text-[11px] text-slate-500 dark:text-slate-400">支持 Touch ID / Face ID / Windows Hello / 密码管理器同步，登录时零 KV 写入且免输密码与验证码。</p>
                            </div>
                        </div>
                        <button type="button" x-on:click="passkeyModalOpen = false" class="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-1">
                            <i class="fas fa-times text-sm"></i>
                        </button>
                    </div>

                    <div x-show="!passkeyAvailable" class="px-3.5 py-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800/70 text-xs text-amber-800 dark:text-amber-200">
                        当前运行环境尚未绑定 KV 存储（<code class="font-mono">SUBSINKER_KV</code>），绑定 KV 后即可启用通行密钥持久化。
                    </div>

                    <div x-show="passkeyMessage" class="px-3.5 py-2.5 rounded-xl border text-xs" x-bind:class="passkeyMessageType === 'success' ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200' : (passkeyMessageType === 'error' ? 'bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-900 text-rose-700 dark:text-rose-300' : 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200')" x-text="passkeyMessage"></div>

                    <div x-show="passkeyAvailable" class="space-y-2">
                        <label class="block text-xs font-medium text-slate-700 dark:text-slate-300">绑定当前设备或密码管理器</label>
                        <div class="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                            <input
                                type="text"
                                x-model="passkeyNameDraft"
                                maxlength={48}
                                placeholder="设备备注（如 MacBook Pro / iPhone）"
                                class="flex-1 min-w-0 px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-800 dark:text-slate-100 focus:outline-none focus:border-primary-500"
                            />
                            <button
                                type="button"
                                x-on:click="registerCurrentPasskey()"
                                x-bind:disabled="passkeyRegistering"
                                class="px-3.5 py-2 rounded-xl bg-primary-600 hover:bg-primary-500 text-white text-xs font-semibold transition-colors shrink-0 flex items-center justify-center gap-1.5 disabled:opacity-60"
                            >
                                <i class="fas text-xs" x-bind:class="passkeyRegistering ? 'fa-spinner fa-spin' : 'fa-plus'"></i>
                                <span x-text="passkeyRegistering ? '等待授权…' : '添加通行密钥'"></span>
                            </button>
                        </div>
                    </div>

                    <div class="space-y-2 pt-2 border-t border-slate-200/70 dark:border-slate-800">
                        <div class="flex items-center justify-between text-xs font-medium text-slate-600 dark:text-slate-300">
                            <span>已绑定的通行密钥</span>
                            <span class="font-mono text-[11px] text-slate-400" x-text="passkeyItems.length + ' / 10'"></span>
                        </div>
                        <div x-show="passkeyLoading" class="py-4 text-center text-xs text-slate-400 font-mono">
                            <i class="fas fa-spinner fa-spin mr-1.5"></i>正在读取…
                        </div>
                        <div x-show="!passkeyLoading && passkeyItems.length === 0" class="py-4 text-center text-xs text-slate-400">
                            暂未绑定任何通行密钥，绑定后仍可随时使用原管理员密码登录。
                        </div>
                        <div x-show="!passkeyLoading && passkeyItems.length > 0" class="space-y-1.5 max-h-48 overflow-y-auto thin-scroll">
                            <template x-for="pk in passkeyItems" x-bind:key="pk.id">
                                <div class="px-3 py-2 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 flex items-center justify-between gap-2 text-xs">
                                    <div class="min-w-0">
                                        <div class="font-medium text-slate-800 dark:text-slate-100 truncate" x-text="pk.name"></div>
                                        <div class="text-[10px] font-mono text-slate-400" x-text="'绑定于 ' + formatPasskeyDate(pk.createdAt) + (pk.alg === -8 ? ' · Ed25519' : ' · ES256')"></div>
                                    </div>
                                    <button
                                        type="button"
                                        x-on:click="removePasskey(pk.id)"
                                        class="px-2 py-1 rounded-lg text-[11px] text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors shrink-0"
                                    >
                                        移除
                                    </button>
                                </div>
                            </template>
                        </div>
                    </div>
                </div>
            </div>
        ) : null}
        </>
    );
};
