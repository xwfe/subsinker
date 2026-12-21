import { html } from 'hono/html';
import { APP_KEYWORDS } from '../../constants.js';

export const MinimalAuthLayout = ({ title, children, lang = 'zh-CN', description, keywords = APP_KEYWORDS }) => {
    return html`
    <!DOCTYPE html>
    <html lang="${lang}">
      <head>
        <meta charset="UTF-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
        <title>${title}</title>
        <meta name="description" content="${description || '订阅链接转换工具'}" />
        <meta name="keywords" content="${keywords}" />
        <link rel="icon" type="image/x-icon" href="/favicon.ico" />
        <script>
          (function () {
            try {
              var saved = localStorage.getItem('theme');
              var isDark = saved === 'dark' || (!saved && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
              if (isDark) document.documentElement.classList.add('dark');
            } catch (_) {}
          })();
        </script>
        <style>
          *, *::before, *::after { box-sizing: border-box; }
          body {
            margin: 0;
            font-family: -apple-system, BlinkMacSystemFont, 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', sans-serif;
            min-height: 100vh;
            min-height: 100dvh;
            padding-bottom: env(safe-area-inset-bottom, 0px);
            background: #f8fafc;
            color: #0f172a;
            -webkit-font-smoothing: antialiased;
          }
          button, a, label, summary { -webkit-tap-highlight-color: transparent; touch-action: manipulation; }
          html.dark body { background: #090d16; color: #f1f5f9; }
          .hidden { display: none !important; }
          .ss-shell { min-height: 100vh; min-height: 100dvh; display: flex; flex-direction: column; }
          .ss-hdr {
            height: 3.5rem;
            border-bottom: 1px solid rgba(226, 232, 240, 0.85);
            background: rgba(255, 255, 255, 0.82);
            backdrop-filter: blur(12px);
          }
          html.dark .ss-hdr { border-bottom-color: rgba(30, 41, 59, 0.88); background: rgba(9, 13, 22, 0.82); }
          .ss-hdr-in { max-width: 56rem; margin: 0 auto; padding: 0 1.25rem; height: 100%; display: flex; align-items: center; justify-content: space-between; }
          .ss-brand { display: inline-flex; align-items: center; gap: 0.625rem; font-size: 0.95rem; font-weight: 600; color: inherit; text-decoration: none; }
          .ss-brand-box { width: 1.75rem; height: 1.75rem; border-radius: 0.5rem; background: #0f172a; border: 1px solid #1e293b; display: inline-flex; align-items: center; justify-content: center; }
          html.dark .ss-brand-box { background: rgba(255,255,255,0.08); border-color: rgba(255,255,255,0.12); }
          .ss-top-actions { display: flex; align-items: center; gap: 0.375rem; }
          .ss-top-btn {
            padding: 0.3rem 0.6rem; font-size: 11px; font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
            color: #64748b; background: transparent; border: none; border-radius: 0.45rem; cursor: pointer; text-decoration: none;
            display: inline-flex; align-items: center; justify-content: center;
          }
          .ss-top-btn:hover { background: rgba(148, 163, 184, 0.16); color: inherit; }
          html.dark .ss-top-btn { color: #94a3b8; }
          .ss-main { flex: 1; display: flex; align-items: center; justify-content: center; padding: 2.25rem 1rem; }
          .ss-card {
            width: 100%; max-width: 27.5rem; border-radius: 1rem; padding: 1.75rem;
            background: rgba(255, 255, 255, 0.95); border: 1px solid rgba(226, 232, 240, 0.95);
            box-shadow: 0 12px 32px rgba(15, 23, 42, 0.06);
          }
          html.dark .ss-card {
            background: rgba(15, 23, 42, 0.9); border-color: rgba(30, 41, 59, 0.95);
            box-shadow: 0 18px 42px rgba(0, 0, 0, 0.45);
          }
          .ss-badge {
            display: inline-flex; align-items: center; gap: 0.4rem; padding: 0.25rem 0.65rem; border-radius: 999px;
            font-size: 11px; font-weight: 600; background: #f0f7ff; color: #01599f; border: 1px solid #bae0fd; margin-bottom: 0.85rem;
          }
          html.dark .ss-badge { background: rgba(7, 40, 73, 0.7); color: #7cc7fb; border-color: rgba(6, 76, 131, 0.7); }
          .ss-h1 { margin: 0; font-size: 1.375rem; font-weight: 700; letter-spacing: -0.015em; }
          .ss-sub { margin: 0.4rem 0 0; font-size: 0.8125rem; color: #64748b; line-height: 1.55; }
          html.dark .ss-sub { color: #94a3b8; }
          .ss-form { margin-top: 1.35rem; display: flex; flex-direction: column; gap: 1rem; }
          .ss-lbl-row { display: flex; align-items: center; justify-content: space-between; margin-bottom: 0.375rem; gap: 0.5rem; }
          .ss-lbl { display: block; font-size: 0.75rem; font-weight: 500; color: #334155; margin-bottom: 0.375rem; }
          .ss-lbl-row .ss-lbl { margin-bottom: 0; }
          html.dark .ss-lbl { color: #cbd5e1; }
          .ss-pow { font-size: 11px; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; color: #059669; }
          html.dark .ss-pow { color: #34d399; }
          .ss-field { position: relative; display: flex; align-items: center; }
          .ss-icon-left { position: absolute; left: 0.8rem; color: #94a3b8; pointer-events: none; display: inline-flex; }
          .ss-input {
            width: 100%; padding: 0.625rem 0.875rem; font-size: 0.875rem; border-radius: 0.75rem;
            border: 1px solid #cbd5e1; background: #f8fafc; color: #0f172a; outline: none; transition: border-color .15s, box-shadow .15s;
          }
          .ss-input-pl { padding-left: 2.25rem; }
          .ss-input-pw { padding-left: 2.25rem; padding-right: 2.4rem; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
          .ss-input-mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
          html.dark .ss-input { border-color: #1e293b; background: rgba(2, 6, 23, 0.75); color: #f1f5f9; }
          .ss-input:focus { border-color: #0c8ee6; box-shadow: 0 0 0 3px rgba(12, 142, 230, 0.2); background: #ffffff; }
          html.dark .ss-input:focus { background: rgba(2, 6, 23, 0.95); }
          .ss-pw-toggle {
            position: absolute; right: 0.5rem; background: transparent; border: none; color: #94a3b8;
            padding: 0.35rem; cursor: pointer; display: inline-flex; align-items: center;
          }
          .ss-pw-toggle:hover { color: #475569; }
          html.dark .ss-pw-toggle:hover { color: #e2e8f0; }
          .ss-cap-row { display: flex; align-items: center; gap: 0.625rem; }
          .ss-cap-btn {
            flex-shrink: 0; width: 164px; height: 44px; padding: 0; border-radius: 0.75rem;
            border: 1px solid #cbd5e1; background: #f1f5f9; overflow: hidden;
            display: inline-flex; align-items: center; justify-content: center; font-size: 11px; color: #64748b; cursor: pointer;
          }
          .ss-cap-btn:hover { border-color: #36aaf5; }
          html.dark .ss-cap-btn { border-color: #334155; background: #1e293b; color: #94a3b8; }
          .ss-pk-box { margin-top: 1.25rem; margin-bottom: 0.25rem; display: flex; flex-direction: column; gap: 0.85rem; }
          .ss-pk-btn {
            width: 100%; padding: 0.68rem 1rem; border-radius: 0.75rem; border: none;
            background: #0070c4; color: #ffffff; font-size: 0.875rem; font-weight: 600; cursor: pointer;
            display: flex; align-items: center; justify-content: center; gap: 0.5rem;
          }
          .ss-pk-btn:hover { background: #0c8ee6; }
          .ss-pk-btn:disabled, .ss-submit:disabled { opacity: 0.6; cursor: not-allowed; }
          .ss-pk-tag { padding: 0.1rem 0.4rem; border-radius: 0.3rem; font-size: 10px; font-family: ui-monospace, monospace; background: rgba(255,255,255,0.2); }
          .ss-divider { display: flex; align-items: center; gap: 0.75rem; font-size: 11px; color: #94a3b8; }
          .ss-divider::before, .ss-divider::after { content: ''; flex: 1; height: 1px; background: rgba(148, 163, 184, 0.25); }
          .ss-rem { display: flex; align-items: flex-start; gap: 0.6rem; cursor: pointer; user-select: none; }
          .ss-rem input { margin-top: 0.18rem; width: 1rem; height: 1rem; accent-color: #0070c4; }
          .ss-rem-title { display: block; font-size: 0.75rem; font-weight: 500; color: #334155; }
          html.dark .ss-rem-title { color: #cbd5e1; }
          .ss-rem-hint { display: block; margin-top: 0.18rem; font-size: 11px; color: #94a3b8; line-height: 1.45; }
          .ss-err {
            display: flex; align-items: center; gap: 0.5rem; padding: 0.625rem 0.85rem; border-radius: 0.75rem;
            background: #fff1f2; border: 1px solid #fecdd3; color: #be123c; font-size: 0.75rem; line-height: 1.45;
          }
          html.dark .ss-err { background: rgba(76, 5, 25, 0.55); border-color: rgba(159, 18, 57, 0.7); color: #fda4af; }
          .ss-submit {
            width: 100%; padding: 0.68rem 1rem; border-radius: 0.75rem; border: none;
            background: #0f172a; color: #ffffff; font-size: 0.875rem; font-weight: 600; cursor: pointer;
            display: flex; align-items: center; justify-content: center; gap: 0.5rem;
          }
          .ss-submit:hover { background: #1e293b; }
          html.dark .ss-submit { background: #0070c4; }
          html.dark .ss-submit:hover { background: #0c8ee6; }
          .ss-cf-box { display: flex; flex-direction: column; align-items: center; gap: 0.45rem; padding: 0.35rem 0; }
          .ss-link-btn {
            background: transparent; border: none; padding: 0; font-size: 11px; color: #0284c7;
            cursor: pointer; text-decoration: underline; text-underline-offset: 2px;
          }
          html.dark .ss-link-btn { color: #38bdf8; }
          .ss-details { margin-top: 1.25rem; padding-top: 1rem; border-top: 1px solid rgba(148, 163, 184, 0.22); font-size: 0.75rem; color: #64748b; }
          html.dark .ss-details { color: #94a3b8; }
          .ss-details summary { cursor: pointer; font-weight: 500; list-style: none; display: flex; align-items: center; justify-content: space-between; }
          .ss-details summary::-webkit-details-marker { display: none; }
          .ss-code {
            display: block; margin: 0.35rem 0 0.55rem; padding: 0.45rem 0.65rem; border-radius: 0.5rem;
            background: #f1f5f9; color: #334155; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 11px; word-break: break-all;
          }
          html.dark .ss-code { background: rgba(2, 6, 23, 0.85); color: #cbd5e1; }
          @media (max-width: 639px) {
            .ss-main { padding: 1.25rem 0.75rem; }
            .ss-card { padding: 1.25rem; border-radius: 0.9rem; }
            .ss-input { font-size: 16px; }
            .ss-cap-btn { width: 138px; }
          }
        </style>
      </head>
      <body>
        ${children}
      </body>
    </html>
  `;
};
