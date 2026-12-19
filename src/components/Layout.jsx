import { html } from 'hono/html'
import { APP_KEYWORDS } from '../constants.js';
import { CODEMIRROR_BUNDLE_ETAG } from '../generated/codemirrorBundle.js';
import { CONVERTER_BUNDLE_ETAG } from '../generated/converterBundle.js';

export const Layout = (props) => {
  const { title, children, lang = 'zh-CN', description, keywords = APP_KEYWORDS, initialWorkspace = 'hub' } = props
  return html`
    <!DOCTYPE html>
    <html lang="${lang}" x-data="appData('${initialWorkspace}')">
      <head>
        <meta charset="UTF-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1.0" />
        <title>${title}</title>
        <meta name="description" content="${description || '订阅链接转换工具'}" />
        <meta name="keywords" content="${keywords}" />
        <link rel="icon" type="image/x-icon" href="/favicon.ico" />
        <link href="https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700&display=swap" rel="stylesheet">
        <script src="https://cdn.tailwindcss.com"></script>
        <link href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.0/css/all.min.css" rel="stylesheet" />
        <script src="https://cdn.jsdelivr.net/npm/js-yaml@4.1.0/dist/js-yaml.min.js"></script>
        <script defer src="/assets/xuker-editor.js?v=${CODEMIRROR_BUNDLE_ETAG}"></script>
        <script defer src="/assets/xuker-converter.js?v=${CONVERTER_BUNDLE_ETAG}"></script>
        <script defer src="https://cdn.jsdelivr.net/npm/alpinejs@3.13.10/dist/cdn.min.js" onerror="window.__alpineFailed=true"></script>
        <script>
          window.__alpineLoaded = false;
          document.addEventListener('alpine:init', () => { window.__alpineLoaded = true; });
          window.addEventListener('DOMContentLoaded', () => {
            if (window.__alpineFailed || !window.__alpineLoaded) {
              console.error('Failed to initialize Alpine.js. Interactive features are disabled.');
              const warning = document.createElement('div');
              warning.className = 'fixed bottom-4 right-4 bg-red-50 text-red-600 border border-red-200 px-4 py-2 rounded-lg shadow';
              warning.textContent = '加载 Alpine.js 失败，页面交互功能不可用，请刷新或检查网络。';
              document.body.appendChild(warning);
            }
          });
        </script>
        <script>
          tailwind.config = {
            darkMode: 'class',
            theme: {
              extend: {
                colors: {
                  primary: {
                    50: '#f0f7ff',
                    100: '#e0effe',
                    200: '#bae0fd',
                    300: '#7cc7fb',
                    400: '#36aaf5',
                    500: '#0c8ee6',
                    600: '#0070c4',
                    700: '#01599f',
                    800: '#064c83',
                    900: '#0b406d',
                    950: '#072849',
                  }
                },
                fontFamily: {
                  sans: ['Inter', '-apple-system', 'BlinkMacSystemFont', 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', 'sans-serif'],
                  mono: ['ui-monospace', 'SFMono-Regular', 'Menlo', 'Monaco', 'Consolas', 'monospace'],
                }
              }
            }
          }
        </script>
        <style>
          body {
            font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'PingFang SC', sans-serif;
            position: relative;
            min-height: 100vh;
            -webkit-font-smoothing: antialiased;
          }

          body::before {
            content: '';
            position: fixed;
            inset: 0;
            z-index: -2;
            background:
              radial-gradient(ellipse 75% 42% at 50% -12%, rgba(12, 142, 230, 0.09) 0%, transparent 65%),
              radial-gradient(circle at 85% 15%, rgba(56, 189, 248, 0.05) 0%, transparent 45%);
            pointer-events: none;
          }

          html.dark body::before {
            background:
              radial-gradient(ellipse 75% 42% at 50% -12%, rgba(12, 142, 230, 0.16) 0%, transparent 65%),
              radial-gradient(circle at 85% 15%, rgba(56, 189, 248, 0.07) 0%, transparent 45%);
          }

          body::after {
            content: '';
            position: fixed;
            inset: 0;
            z-index: -1;
            pointer-events: none;
            background-image: radial-gradient(rgba(100, 116, 139, 0.14) 1px, transparent 1px);
            background-size: 24px 24px;
            mask-image: radial-gradient(ellipse 80% 55% at 50% 0%, #000 25%, transparent 80%);
            -webkit-mask-image: radial-gradient(ellipse 80% 55% at 50% 0%, #000 25%, transparent 80%);
          }

          html.dark body::after {
            background-image: radial-gradient(rgba(148, 163, 184, 0.1) 1px, transparent 1px);
          }

          textarea::-webkit-scrollbar,
          .cm-scroller::-webkit-scrollbar,
          .thin-scroll::-webkit-scrollbar {
            width: 6px;
            height: 6px;
          }
          textarea::-webkit-scrollbar-thumb,
          .cm-scroller::-webkit-scrollbar-thumb,
          .thin-scroll::-webkit-scrollbar-thumb {
            background-color: rgba(148, 163, 184, 0.35);
            border-radius: 9999px;
          }
          .xuker-cm-shell > [data-cm-mount],
          .xuker-cm-shell .cm-editor {
            height: 100%;
            max-height: 100%;
          }
          .xuker-cm-shell .cm-scroller {
            min-height: 0;
            max-height: 100%;
            overflow: auto !important;
            overscroll-behavior: contain;
          }

          [x-cloak] { display: none !important; }
        </style>
        <script>
          function resolveWorkspaceFromLocation(fallbackWs) {
            try {
              const path = (window.location && window.location.pathname) || '/';
              if (path === '/converter' || path.startsWith('/converter/')) return 'converter';
              if (path === '/rules' || path.startsWith('/rules/')) return 'rules';
              const sp = new URLSearchParams((window.location && window.location.search) || '');
              const tab = sp.get('workspace') || sp.get('tab');
              if (tab === 'converter' || tab === 'rules' || tab === 'hub') return tab;
            } catch (_) {}
            return fallbackWs || 'hub';
          }

          function workspaceToPath(ws) {
            if (ws === 'converter') return '/converter';
            if (ws === 'rules') return '/rules';
            return '/';
          }

          function appData(initialWs) {
            return {
              darkMode: localStorage.getItem('theme') === 'dark' || (!localStorage.getItem('theme') && window.matchMedia('(prefers-color-scheme: dark)').matches),
              activeWorkspace: resolveWorkspaceFromLocation(initialWs || 'hub'),
              rulesBadgeCount: 0,
              historyCount: 0,
              historyRestored: false,
              selectWorkspace(ws, pushHistory = true) {
                const next = (ws === 'converter' || ws === 'rules') ? ws : 'hub';
                this.activeWorkspace = next;
                if (pushHistory && window.history && typeof window.history.pushState === 'function') {
                  const nextPath = workspaceToPath(next);
                  const search = (window.location && window.location.search) || '';
                  if (window.location.pathname !== nextPath) {
                    window.history.pushState({ workspace: next }, '', nextPath + search);
                  }
                }
                window.dispatchEvent(new CustomEvent('xuker:workspace-changed', { detail: { workspace: next } }));
                if (window.XukerEditor && typeof window.XukerEditor.refreshAllMeasures === 'function') {
                  requestAnimationFrame(() => window.XukerEditor.refreshAllMeasures());
                }
              },
              openHistory() {
                window.dispatchEvent(new CustomEvent('xuker:open-history'));
              },
              toggleDarkMode() {
                this.darkMode = !this.darkMode;
                localStorage.setItem('theme', this.darkMode ? 'dark' : 'light');
                if (this.darkMode) {
                  document.documentElement.classList.add('dark');
                } else {
                  document.documentElement.classList.remove('dark');
                }
              },
              init() {
                if (this.darkMode) {
                  document.documentElement.classList.add('dark');
                }
                window.addEventListener('xuker:history-state', (e) => {
                  this.historyCount = Number(e.detail?.count) || 0;
                  this.historyRestored = Boolean(e.detail?.restored);
                });
                window.addEventListener('xuker:workspace-sync', (e) => {
                  if (e.detail?.workspace) {
                    this.activeWorkspace = e.detail.workspace;
                  }
                  if (typeof e.detail?.rulesCount === 'number') {
                    this.rulesBadgeCount = e.detail.rulesCount;
                  }
                });
                window.addEventListener('popstate', () => {
                  const next = resolveWorkspaceFromLocation('hub');
                  this.selectWorkspace(next, false);
                });
              }
            }
          }

          function updateChecker(currentVersion, apiUrl) {
            return {
              currentVersion: currentVersion,
              latestVersion: '',
              showUpdateToast: false,
              init() {
                setTimeout(() => this.checkForUpdates(), 3000);
              },
              async checkForUpdates() {
                try {
                  const dismissedVersion = localStorage.getItem('xuker_dismissed_version');
                  const lastCheck = localStorage.getItem('xuker_last_version_check');
                  const now = Date.now();

                  if (lastCheck && (now - parseInt(lastCheck, 10)) < 3600000) {
                    const cachedVersion = localStorage.getItem('xuker_latest_version');
                    if (cachedVersion && cachedVersion !== dismissedVersion && this.compareVersions(cachedVersion, this.currentVersion) > 0) {
                      this.latestVersion = cachedVersion;
                      this.showUpdateToast = true;
                    }
                    return;
                  }

                  const response = await fetch(apiUrl, {
                    headers: { 'Accept': 'application/vnd.github.v3+json' }
                  });

                  if (!response.ok) return;

                  const data = await response.json();
                  const latestVersion = (data.tag_name || '').replace(/^v/, '');

                  localStorage.setItem('xuker_latest_version', latestVersion);
                  localStorage.setItem('xuker_last_version_check', now.toString());

                  if (latestVersion && latestVersion !== dismissedVersion && this.compareVersions(latestVersion, this.currentVersion) > 0) {
                    this.latestVersion = latestVersion;
                    this.showUpdateToast = true;
                  }
                } catch (error) {
                  console.debug('Version check skipped:', error.message);
                }
              },
              compareVersions(v1, v2) {
                const parts1 = v1.split('.').map(Number);
                const parts2 = v2.split('.').map(Number);
                for (let i = 0; i < Math.max(parts1.length, parts2.length); i++) {
                  const p1 = parts1[i] || 0;
                  const p2 = parts2[i] || 0;
                  if (p1 > p2) return 1;
                  if (p1 < p2) return -1;
                }
                return 0;
              },
              dismissUpdate() {
                this.showUpdateToast = false;
                localStorage.setItem('xuker_dismissed_version', this.latestVersion);
              }
            }
          }
        </script>
      </head>
      <body class="bg-[#f8fafc] dark:bg-[#090d16] text-slate-900 dark:text-slate-100 transition-colors duration-200 selection:bg-primary-500/20 selection:text-primary-700 dark:selection:text-primary-300">
        ${children}
      </body>
    </html>
  `
}
