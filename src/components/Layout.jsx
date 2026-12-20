import { html } from 'hono/html'
import { APP_KEYWORDS } from '../constants.js';
import { CODEMIRROR_BUNDLE_ETAG } from '../generated/codemirrorBundle.js';
import { CONVERTER_BUNDLE_ETAG } from '../generated/converterBundle.js';

export const Layout = (props) => {
  const { title, children, lang = 'zh-CN', description, keywords = APP_KEYWORDS, initialWorkspace = 'hub', minimalShell = false } = props
  if (minimalShell) {
    return html`
    <!DOCTYPE html>
    <html lang="${lang}">
      <head>
        <meta charset="UTF-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1.0" />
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
            background: #f8fafc;
            color: #0f172a;
            -webkit-font-smoothing: antialiased;
          }
          html.dark body { background: #090d16; color: #f1f5f9; }
          .hidden { display: none !important; }
          .ss-shell { min-height: 100vh; display: flex; flex-direction: column; }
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
        </style>
      </head>
      <body>
        ${children}
      </body>
    </html>
    `;
  }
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

          function pkB64UrlToBuf(b64) {
            const s = String(b64 || '').split('-').join('+').split('_').join('/');
            const pad = s.length % 4 ? '='.repeat(4 - (s.length % 4)) : '';
            const bin = atob(s + pad);
            const u8 = new Uint8Array(bin.length);
            for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
            return u8.buffer;
          }

          function pkBufToB64Url(buf) {
            if (!buf) return '';
            const u8 = new Uint8Array(buf);
            let bin = '';
            for (let i = 0; i < u8.length; i++) bin += String.fromCharCode(u8[i]);
            return btoa(bin).split('+').join('-').split('/').join('_').split('=').join('');
          }

          function appData(initialWs) {
            return {
              darkMode: localStorage.getItem('theme') === 'dark' || (!localStorage.getItem('theme') && window.matchMedia('(prefers-color-scheme: dark)').matches),
              activeWorkspace: resolveWorkspaceFromLocation(initialWs || 'hub'),
              rulesBadgeCount: 0,
              historyCount: 0,
              historyRestored: false,
              passkeyModalOpen: false,
              passkeyAvailable: true,
              passkeyItems: [],
              passkeyLoading: false,
              passkeyRegistering: false,
              passkeyNameDraft: '',
              passkeyMessage: '',
              passkeyMessageType: 'info',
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
                window.dispatchEvent(new CustomEvent('subsinker:workspace-changed', { detail: { workspace: next } }));
                if (window.SubSinkerEditor && typeof window.SubSinkerEditor.refreshAllMeasures === 'function') {
                  requestAnimationFrame(() => window.SubSinkerEditor.refreshAllMeasures());
                }
              },
              openHistory() {
                window.dispatchEvent(new CustomEvent('subsinker:open-history'));
              },
              async openPasskeyModal() {
                this.passkeyModalOpen = true;
                this.passkeyMessage = '';
                if (!this.passkeyNameDraft) {
                  const ua = (navigator && navigator.userAgent) || '';
                  if (/Mac/i.test(ua)) this.passkeyNameDraft = 'Mac (Touch ID)';
                  else if (/iPhone|iPad/i.test(ua)) this.passkeyNameDraft = 'iPhone / iPad';
                  else if (/Windows/i.test(ua)) this.passkeyNameDraft = 'Windows Hello';
                  else if (/Android/i.test(ua)) this.passkeyNameDraft = 'Android Passkey';
                  else this.passkeyNameDraft = '当前设备';
                }
                await this.loadPasskeys();
              },
              async loadPasskeys() {
                this.passkeyLoading = true;
                try {
                  const res = await fetch('/auth/passkey/credentials', { cache: 'no-store' });
                  if (!res.ok) throw new Error('读取通行密钥列表失败');
                  const data = await res.json();
                  this.passkeyAvailable = data.available !== false;
                  this.passkeyItems = Array.isArray(data.items) ? data.items : [];
                } catch (err) {
                  this.passkeyMessage = (err && err.message) || '读取通行密钥失败';
                  this.passkeyMessageType = 'error';
                } finally {
                  this.passkeyLoading = false;
                }
              },
              async registerCurrentPasskey() {
                this.passkeyMessage = '';
                if (!window.PublicKeyCredential || !navigator.credentials || !navigator.credentials.create) {
                  this.passkeyMessage = '当前浏览器或非 HTTPS 环境不支持 WebAuthn 通行密钥。';
                  this.passkeyMessageType = 'error';
                  return;
                }
                this.passkeyRegistering = true;
                try {
                  const optRes = await fetch('/auth/passkey/register-options', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: '{}'
                  });
                  const optData = await optRes.json();
                  if (!optRes.ok || !optData || !optData.ok) {
                    throw new Error((optData && optData.message) || '获取注册挑战失败');
                  }
                  const o = optData.options;
                  const cred = await navigator.credentials.create({
                    publicKey: {
                      challenge: pkB64UrlToBuf(o.challenge),
                      rp: o.rp,
                      user: {
                        id: pkB64UrlToBuf(o.user.id),
                        name: o.user.name,
                        displayName: o.user.displayName
                      },
                      pubKeyCredParams: o.pubKeyCredParams,
                      timeout: o.timeout || 60000,
                      attestation: o.attestation || 'none',
                      authenticatorSelection: o.authenticatorSelection,
                      excludeCredentials: (o.excludeCredentials || []).map((c) => ({
                        type: 'public-key',
                        id: pkB64UrlToBuf(c.id),
                        ...(c.transports && c.transports.length ? { transports: c.transports } : {})
                      }))
                    }
                  });
                  if (!cred) throw new Error('已取消绑定通行密钥');
                  const resp = cred.response;
                  const pubKeyBuf = typeof resp.getPublicKey === 'function' ? resp.getPublicKey() : null;
                  const authDataBuf = typeof resp.getAuthenticatorData === 'function' ? resp.getAuthenticatorData() : null;
                  const alg = typeof resp.getPublicKeyAlgorithm === 'function' ? resp.getPublicKeyAlgorithm() : -7;
                  const transports = typeof resp.getTransports === 'function' ? resp.getTransports() : [];

                  const saveRes = await fetch('/auth/passkey/register', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                      challengeToken: optData.challengeToken,
                      credential: {
                        id: cred.id || pkBufToB64Url(cred.rawId),
                        name: (this.passkeyNameDraft || '').trim() || '通行密钥',
                        type: cred.type,
                        response: {
                          clientDataJSON: pkBufToB64Url(resp.clientDataJSON),
                          attestationObject: pkBufToB64Url(resp.attestationObject),
                          authenticatorData: authDataBuf ? pkBufToB64Url(authDataBuf) : '',
                          publicKey: pubKeyBuf ? pkBufToB64Url(pubKeyBuf) : '',
                          publicKeyAlgorithm: alg,
                          transports: transports
                        }
                      }
                    })
                  });
                  const saveData = await saveRes.json();
                  if (!saveRes.ok || !saveData || !saveData.ok) {
                    throw new Error((saveData && saveData.message) || '保存通行密钥失败');
                  }
                  this.passkeyMessage = '通行密钥绑定成功！下次打开登录页即可直接指纹/面容免验证码一键登录。';
                  this.passkeyMessageType = 'success';
                  await this.loadPasskeys();
                } catch (err) {
                  if (err && (err.name === 'NotAllowedError' || err.name === 'AbortError')) {
                    this.passkeyMessage = '已取消生物识别或系统通行密钥授权。';
                  } else {
                    this.passkeyMessage = (err && err.message) || '绑定通行密钥失败';
                  }
                  this.passkeyMessageType = 'error';
                } finally {
                  this.passkeyRegistering = false;
                }
              },
              async removePasskey(id) {
                if (!id) return;
                this.passkeyMessage = '';
                try {
                  const res = await fetch('/auth/passkey/credentials/' + encodeURIComponent(id), {
                    method: 'DELETE'
                  });
                  const data = await res.json();
                  if (!res.ok || !data || !data.ok) {
                    throw new Error((data && data.message) || '移除失败');
                  }
                  this.passkeyMessage = '已移除该设备的通行密钥。';
                  this.passkeyMessageType = 'info';
                  await this.loadPasskeys();
                } catch (err) {
                  this.passkeyMessage = (err && err.message) || '移除通行密钥失败';
                  this.passkeyMessageType = 'error';
                }
              },
              formatPasskeyDate(ts) {
                if (!ts) return '';
                const d = new Date(Number(ts));
                const y = d.getFullYear();
                const m = String(d.getMonth() + 1).padStart(2, '0');
                const day = String(d.getDate()).padStart(2, '0');
                return y + '-' + m + '-' + day;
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
                window.addEventListener('subsinker:history-state', (e) => {
                  this.historyCount = Number(e.detail?.count) || 0;
                  this.historyRestored = Boolean(e.detail?.restored);
                });
                window.addEventListener('subsinker:workspace-sync', (e) => {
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
                  const dismissedVersion = localStorage.getItem('subsinker_dismissed_version');
                  const lastCheck = localStorage.getItem('subsinker_last_version_check');
                  const now = Date.now();

                  if (lastCheck && (now - parseInt(lastCheck, 10)) < 3600000) {
                    const cachedVersion = localStorage.getItem('subsinker_latest_version');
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

                  localStorage.setItem('subsinker_latest_version', latestVersion);
                  localStorage.setItem('subsinker_last_version_check', now.toString());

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
                localStorage.setItem('subsinker_dismissed_version', this.latestVersion);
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
