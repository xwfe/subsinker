import { html, raw } from 'hono/html';
import { APP_KEYWORDS } from '../constants.js';
import { CODEMIRROR_BUNDLE_ETAG } from '../generated/codemirrorBundle.js';
import { CONVERTER_BUNDLE_ETAG } from '../generated/converterBundle.js';
import { MinimalAuthLayout } from './layout/MinimalAuthLayout.jsx';
import { buildLayoutClientScript } from './layout/layoutClientScript.js';

export const Layout = (props) => {
  const { title, children, lang = 'zh-CN', description, keywords = APP_KEYWORDS, initialWorkspace = 'hub', minimalShell = false } = props;
  if (minimalShell) {
    return MinimalAuthLayout({ title, children, lang, description, keywords });
  }
  return html`
    <!DOCTYPE html>
    <html lang="${lang}" x-data="appData('${initialWorkspace}')">
      <head>
        <meta charset="UTF-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
        <title>${title}</title>
        <meta name="description" content="${description || '订阅链接转换工具'}" />
        <meta name="keywords" content="${keywords}" />
        <link rel="icon" type="image/x-icon" href="/favicon.ico" />
        <link href="https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700&display=swap" rel="stylesheet">
        <script src="https://cdn.tailwindcss.com"></script>
        <link href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.0/css/all.min.css" rel="stylesheet" />
        <script src="https://cdn.jsdelivr.net/npm/js-yaml@4.1.0/dist/js-yaml.min.js"></script>
        <script defer src="/assets/subsinker-editor.js?v=${CODEMIRROR_BUNDLE_ETAG}"></script>
        <script defer src="/assets/subsinker-converter.js?v=${CONVERTER_BUNDLE_ETAG}"></script>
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
          html {
            -webkit-text-size-adjust: 100%;
            overflow-x: clip;
          }

          body {
            font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'PingFang SC', sans-serif;
            position: relative;
            min-height: 100vh;
            min-height: 100dvh;
            overflow-x: clip;
            padding-bottom: env(safe-area-inset-bottom, 0px);
            -webkit-font-smoothing: antialiased;
          }

          button, a, label, summary, [role="button"], [role="tab"] {
            -webkit-tap-highlight-color: transparent;
            touch-action: manipulation;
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
          .no-scrollbar::-webkit-scrollbar {
            display: none;
          }
          .no-scrollbar {
            -ms-overflow-style: none;
            scrollbar-width: none;
          }
          .subsinker-cm-shell > [data-cm-mount],
          .subsinker-cm-shell .cm-editor {
            height: 100%;
            max-height: 100%;
          }
          .subsinker-cm-shell .cm-scroller {
            min-height: 0;
            max-height: 100%;
            overflow: auto !important;
            overscroll-behavior: contain;
            -webkit-overflow-scrolling: touch;
          }

          /* Prevent iOS Safari forced page zoom on input focus while keeping pinch-zoom accessible */
          @supports (-webkit-touch-callout: none) {
            @media (max-width: 639px) {
              input:not([type="checkbox"]):not([type="radio"]),
              select,
              textarea,
              .subsinker-cm-shell .cm-content {
                font-size: 16px !important;
              }
            }
          }

          @media (pointer: coarse) {
            .cm-subsinker-probe-btn,
            .cm-subsinker-qr-btn {
              height: 24px !important;
              padding: 2px 9px !important;
              font-size: 11px !important;
            }
          }

          [x-cloak] { display: none !important; }
        </style>
        <script>
${raw(buildLayoutClientScript())}
        </script>
      </head>
      <body class="bg-[#f8fafc] dark:bg-[#090d16] text-slate-900 dark:text-slate-100 transition-colors duration-200 selection:bg-primary-500/20 selection:text-primary-700 dark:selection:text-primary-300">
        ${children}
      </body>
    </html>
  `
}
