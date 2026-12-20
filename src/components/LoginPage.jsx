/** @jsxRuntime automatic */
/** @jsxImportSource hono/jsx */
import { raw } from 'hono/html';
import { Layout } from './Layout.jsx';
import { APP_NAME } from '../constants.js';

export const LoginPage = ({
    lang = 'zh-CN',
    defaultUsername = 'admin',
    turnstileSiteKey = '',
    turnstileStrict = false,
    passkeySupported = false,
    initialChallenge = null
}) => {
    const isEn = lang === 'en-US';
    const nextLang = isEn ? 'zh-CN' : 'en-US';
    const nextLangLabel = isEn ? '中文' : 'EN';
    const useTurnstilePrimary = Boolean(turnstileSiteKey);
    const ssrSvg = initialChallenge && typeof initialChallenge.svg === 'string' ? initialChallenge.svg : '';
    const ssrToken = initialChallenge && typeof initialChallenge.challengeToken === 'string' ? initialChallenge.challengeToken : '';
    const ssrDiff = initialChallenge && Number.isInteger(initialChallenge.powDifficulty) ? initialChallenge.powDifficulty : 12;
    const ssrHasPasskeys = Boolean(initialChallenge && initialChallenge.hasPasskeys);

    const copy = isEn
        ? {
            pageTitle: `Sign In · ${APP_NAME}`,
            badge: 'Private Subscription Hub',
            heading: `Sign in to ${APP_NAME}`,
            subtitle: 'Multi-layer anti-brute-force protection active. Client 24–128 char short links remain accessible without login.',
            passkeyBtn: 'Sign in with Passkey (Touch ID / Face ID)',
            passkeyVerifying: 'Waiting for Passkey verification...',
            passkeyReadyBadge: 'Bound',
            passkeyDivider: 'or sign in with password',
            passkeyUnsupported: 'This browser does not support WebAuthn Passkeys.',
            passkeyCanceled: 'Passkey verification was canceled.',
            usernameLabel: 'Admin Username',
            passwordLabel: 'Admin Password',
            passwordPlaceholder: 'Enter administrator password',
            showPassword: 'Show or hide password',
            captchaLabel: 'Security Verification (click image to refresh)',
            captchaPlaceholder: 'Result',
            captchaRefreshTitle: 'Click to refresh verification code',
            captchaLoading: 'Loading...',
            powReady: 'PoW ready',
            powComputing: 'Computing PoW...',
            cfLabel: 'Cloudflare Security Challenge',
            cfWaiting: 'Complete Cloudflare verification above first.',
            cfFallbackBtn: 'Cloudflare widget blocked? Switch to built-in offline verification',
            cfBackBtn: 'Switch back to Cloudflare Turnstile challenge',
            rememberLabel: 'Keep me signed in for 30 days on this browser',
            rememberHint: 'HttpOnly signed session + IP rate-limit protection · Rotating ADMIN_PASSWORD revokes all sessions.',
            submitBtn: 'Verify & Enter Workspace',
            submittingBtn: 'Verifying...',
            emptyPassword: 'Please enter your administrator password.',
            emptyCaptcha: 'Please enter the arithmetic verification result.',
            loginFailed: 'Verification or password incorrect.',
            networkFailed: 'Unable to reach server. Click captcha to retry.',
            forgotSummary: 'Forgot your admin password?',
            forgotLocal: '1. Check local .dev.vars in your repository:',
            forgotReset: '2. Or set a new password directly on Cloudflare Workers:',
            toggleTheme: 'Toggle dark mode'
        }
        : {
            pageTitle: `登录 · ${APP_NAME}`,
            badge: '私有订阅聚合工作台',
            heading: `登录 ${APP_NAME} 管理台`,
            subtitle: '已启用多重防爆破安全验证 · 代理客户端拉取 24–128 位随机短链免登录直通',
            passkeyBtn: '使用通行密钥 (Passkey / Touch ID) 一键登录',
            passkeyVerifying: '正在唤起系统生物识别校验…',
            passkeyReadyBadge: '免密秒进',
            passkeyDivider: '或使用管理员密码验证',
            passkeyUnsupported: '当前浏览器环境不支持 WebAuthn 通行密钥。',
            passkeyCanceled: '已取消通行密钥验证，可重试或使用密码登录。',
            usernameLabel: '管理员账号',
            passwordLabel: '管理员密码',
            passwordPlaceholder: '请输入管理员密码',
            showPassword: '显示或隐藏密码',
            captchaLabel: '人机安全验证（点击图形可刷新）',
            captchaPlaceholder: '输入计算结果',
            captchaRefreshTitle: '看不清？点击换一张验证码',
            captchaLoading: '加载验证码…',
            powReady: '安全算力校验就绪',
            powComputing: '正在生成安全算力证明…',
            cfLabel: 'Cloudflare 官方人机安全挑战',
            cfWaiting: '请先等待上方 Cloudflare 安全挑战自动通过或完成勾选。',
            cfFallbackBtn: 'CF 挑战加载受阻？切换内置离线验证码',
            cfBackBtn: '切回 Cloudflare Turnstile 官方挑战',
            rememberLabel: '本机记住登录状态（30 天免输密码）',
            rememberHint: '内置离线零 CDN 阻塞挑战 / Cloudflare Turnstile + IP 失败锁定保护；重置服务端密码后旧会话即刻失效。',
            submitBtn: '验证并进入工作台',
            submittingBtn: '正在安全校验…',
            emptyPassword: '请输入管理员密码。',
            emptyCaptcha: '请填写图形算术验证码结果。',
            loginFailed: '验证码或密码不正确，请核对后重试。',
            networkFailed: '网络请求超时，请点击验证码图片重试。',
            forgotSummary: '忘记之前的管理员密码？',
            forgotLocal: '1. 查看本机仓库根目录下的 .dev.vars 文件：',
            forgotReset: '2. 或直接在终端重置 Cloudflare 线上密码：',
            toggleTheme: '切换明暗主题'
        };

    const turnstileScriptUrl = ['https:', '', 'challenges.cloudflare.com', 'turnstile', 'v0', 'api.js'].join('/');

    const inlineScript = `
      (function () {
        function getCleanRedirectTarget() {
          try {
            var sp = new URLSearchParams(window.location.search || '');
            if (sp.has('password') || sp.has('captchaAnswer') || sp.has('website')) {
              var lang = sp.get('lang');
              var clean = window.location.pathname + (lang ? ('?lang=' + encodeURIComponent(lang)) : '');
              if (window.history && typeof window.history.replaceState === 'function') {
                window.history.replaceState(null, '', clean);
              }
              return clean;
            }
          } catch (_) {}
          return window.location.pathname + window.location.search;
        }
        getCleanRedirectTarget();

        var themeBtn = document.getElementById('subsinker-theme-toggle');
        if (themeBtn) {
          themeBtn.addEventListener('click', function () {
            var isDark = document.documentElement.classList.toggle('dark');
            try { localStorage.setItem('theme', isDark ? 'dark' : 'light'); } catch (_) {}
          });
        }

        var form = document.getElementById('subsinker-login-form');
        if (!form) return;
        var userEl = document.getElementById('subsinker-username');
        var passEl = document.getElementById('subsinker-password');
        var localCapWrap = document.getElementById('subsinker-local-captcha-wrap');
        var cfWrap = document.getElementById('subsinker-turnstile-wrap');
        var cfFallbackBtn = document.getElementById('subsinker-cf-fallback-btn');
        var cfBackBtn = document.getElementById('subsinker-cf-back-btn');
        var captchaEl = document.getElementById('subsinker-captcha-answer');
        var captchaBox = document.getElementById('subsinker-captcha-svg');
        var powBadge = document.getElementById('subsinker-pow-status');
        var honeypotEl = document.getElementById('subsinker-website-hp');
        var remEl = document.getElementById('subsinker-remember');
        var toggleBtn = document.getElementById('subsinker-toggle-pw');
        var errBox = document.getElementById('subsinker-login-error');
        var errText = document.getElementById('subsinker-login-error-text');
        var submitBtn = document.getElementById('subsinker-login-submit');
        var submitLabel = document.getElementById('subsinker-login-submit-label');
        var passkeyBox = document.getElementById('subsinker-passkey-box');
        var passkeyBtn = document.getElementById('subsinker-passkey-login-btn');
        var passkeyLabel = document.getElementById('subsinker-passkey-login-label');
        var passkeyBadge = document.getElementById('subsinker-passkey-ready-badge');

        var HAS_TURNSTILE = ${JSON.stringify(useTurnstilePrimary)};
        var TURNSTILE_STRICT = ${JSON.stringify(Boolean(turnstileStrict))};
        var useLocalFallback = false;

        var MSG_EMPTY_PW = ${JSON.stringify(copy.emptyPassword)};
        var TXT_PK_BTN = ${JSON.stringify(copy.passkeyBtn)};
        var TXT_PK_WAIT = ${JSON.stringify(copy.passkeyVerifying)};
        var MSG_PK_UNSUP = ${JSON.stringify(copy.passkeyUnsupported)};
        var MSG_PK_CANCEL = ${JSON.stringify(copy.passkeyCanceled)};
        var MSG_EMPTY_CAP = ${JSON.stringify(copy.emptyCaptcha)};
        var MSG_CF_WAIT = ${JSON.stringify(copy.cfWaiting)};
        var MSG_FAIL = ${JSON.stringify(copy.loginFailed)};
        var MSG_NET = ${JSON.stringify(copy.networkFailed)};
        var TXT_SUBMIT = ${JSON.stringify(copy.submitBtn)};
        var TXT_LOADING = ${JSON.stringify(copy.submittingBtn)};
        var TXT_POW_WORK = ${JSON.stringify(copy.powComputing)};
        var TXT_POW_OK = ${JSON.stringify(copy.powReady)};

        var currentChallengeToken = ${JSON.stringify(ssrToken)};
        var currentPowDifficulty = ${JSON.stringify(ssrDiff)};
        var currentPowPromise = null;
        var challengeEpoch = 0;

        function isUsingTurnstileNow() {
          return HAS_TURNSTILE && !useLocalFallback;
        }

        function showError(msg) {
          if (!errBox || !errText) return;
          errText.textContent = msg;
          errBox.classList.remove('hidden');
        }

        function clearError() {
          if (!errBox) return;
          errBox.classList.add('hidden');
        }

        function checkZeroBits(bytes, bits) {
          var full = Math.floor(bits / 8);
          var rem = bits % 8;
          for (var i = 0; i < full; i++) {
            if (bytes[i] !== 0) return false;
          }
          if (rem > 0) {
            var mask = (0xff << (8 - rem)) & 0xff;
            if ((bytes[full] & mask) !== 0) return false;
          }
          return true;
        }

        async function solvePow(token, difficulty, epoch) {
          if (!token) return '';
          if (powBadge) powBadge.textContent = TXT_POW_WORK;
          var enc = new TextEncoder();
          var nonce = 0;
          while (epoch === challengeEpoch) {
            var candidate = nonce.toString(36);
            var buf = await crypto.subtle.digest('SHA-256', enc.encode(token + ':' + candidate));
            if (checkZeroBits(new Uint8Array(buf), difficulty)) {
              if (epoch === challengeEpoch && powBadge) powBadge.textContent = TXT_POW_OK;
              return candidate;
            }
            nonce++;
            if (nonce % 600 === 0) {
              await new Promise(function (r) { setTimeout(r, 0); });
            }
          }
          return '';
        }

        async function loadChallenge() {
          challengeEpoch++;
          var myEpoch = challengeEpoch;
          currentChallengeToken = '';
          currentPowPromise = null;
          if (captchaEl) captchaEl.value = '';
          var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
          var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, 8000) : null;
          try {
            var res = await fetch('/auth/challenge', {
              cache: 'no-store',
              signal: ctrl ? ctrl.signal : undefined
            });
            var data = await res.json();
            if (!res.ok || !data || !data.ok) {
              showError((data && data.message) || MSG_NET);
              return;
            }
            if (myEpoch !== challengeEpoch) return;
            currentChallengeToken = data.challengeToken;
            currentPowDifficulty = data.powDifficulty || 12;
            if (captchaBox) captchaBox.innerHTML = data.svg;
            if (passkeyBox && data.hasPasskeys && window.PublicKeyCredential) {
              passkeyBox.classList.remove('hidden');
              if (passkeyBadge) passkeyBadge.classList.remove('hidden');
            }
            if (!isUsingTurnstileNow()) {
              currentPowPromise = solvePow(currentChallengeToken, currentPowDifficulty, myEpoch);
            }
          } catch (_) {
            showError(MSG_NET);
          } finally {
            if (timer) clearTimeout(timer);
          }
        }

        // Start PoW immediately from SSR-inlined challenge (0 extra network requests on initial paint!)
        if (currentChallengeToken) {
          challengeEpoch = 1;
          if (!isUsingTurnstileNow()) {
            currentPowPromise = solvePow(currentChallengeToken, currentPowDifficulty, 1);
          }
        } else if (!isUsingTurnstileNow()) {
          loadChallenge();
        }

        if (cfFallbackBtn && !TURNSTILE_STRICT) {
          cfFallbackBtn.addEventListener('click', function () {
            clearError();
            useLocalFallback = true;
            if (cfWrap) cfWrap.classList.add('hidden');
            if (localCapWrap) localCapWrap.classList.remove('hidden');
            if (currentChallengeToken && !currentPowPromise) {
              challengeEpoch++;
              currentPowPromise = solvePow(currentChallengeToken, currentPowDifficulty, challengeEpoch);
            } else if (!currentChallengeToken) {
              loadChallenge();
            }
            if (captchaEl) captchaEl.focus();
          });
        }

        if (cfBackBtn) {
          cfBackBtn.addEventListener('click', function () {
            clearError();
            useLocalFallback = false;
            if (localCapWrap) localCapWrap.classList.add('hidden');
            if (cfWrap) cfWrap.classList.remove('hidden');
          });
        }

        if (captchaBox) {
          captchaBox.addEventListener('click', function () {
            clearError();
            loadChallenge();
          });
        }

        if (toggleBtn && passEl) {
          toggleBtn.addEventListener('click', function () {
            passEl.type = passEl.type === 'password' ? 'text' : 'password';
            passEl.focus();
          });
        }

        if (passEl) {
          passEl.addEventListener('input', clearError);
          setTimeout(function () { passEl.focus(); }, 30);
        }
        if (captchaEl) {
          captchaEl.addEventListener('input', clearError);
        }

        function b64UrlToBuf(b64) {
          var s = String(b64 || '').split('-').join('+').split('_').join('/');
          var pad = s.length % 4 ? '='.repeat(4 - (s.length % 4)) : '';
          var bin = atob(s + pad);
          var u8 = new Uint8Array(bin.length);
          for (var i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
          return u8.buffer;
        }

        function bufToB64Url(buf) {
          var u8 = new Uint8Array(buf);
          var bin = '';
          for (var i = 0; i < u8.length; i++) bin += String.fromCharCode(u8[i]);
          return btoa(bin).split('+').join('-').split('/').join('_').split('=').join('');
        }

        if (passkeyBtn) {
          if (!window.PublicKeyCredential && passkeyBox) {
            passkeyBox.classList.add('hidden');
          }
          passkeyBtn.addEventListener('click', async function () {
            clearError();
            if (!window.PublicKeyCredential || !navigator.credentials || !navigator.credentials.get) {
              showError(MSG_PK_UNSUP);
              return;
            }
            passkeyBtn.disabled = true;
            if (passkeyLabel) passkeyLabel.textContent = TXT_PK_WAIT;
            try {
              var optRes = await fetch('/auth/passkey/login-options', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: '{}'
              });
              var optData = await optRes.json();
              if (!optRes.ok || !optData || !optData.ok) {
                showError((optData && optData.message) || MSG_FAIL);
                return;
              }
              var pubOpts = optData.options;
              var allowList = (pubOpts.allowCredentials || []).map(function (c) {
                var item = { type: 'public-key', id: b64UrlToBuf(c.id) };
                if (c.transports && c.transports.length) item.transports = c.transports;
                return item;
              });
              var assertion = await navigator.credentials.get({
                publicKey: {
                  challenge: b64UrlToBuf(pubOpts.challenge),
                  rpId: pubOpts.rpId,
                  timeout: pubOpts.timeout || 60000,
                  userVerification: pubOpts.userVerification || 'preferred',
                  allowCredentials: allowList
                }
              });
              if (!assertion) {
                showError(MSG_PK_CANCEL);
                return;
              }
              var remember = !!(remEl && remEl.checked);
              var verifyRes = await fetch('/auth/passkey/login', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  challengeToken: optData.challengeToken,
                  remember: remember,
                  credential: {
                    id: assertion.id || bufToB64Url(assertion.rawId),
                    type: assertion.type,
                    response: {
                      clientDataJSON: bufToB64Url(assertion.response.clientDataJSON),
                      authenticatorData: bufToB64Url(assertion.response.authenticatorData),
                      signature: bufToB64Url(assertion.response.signature),
                      userHandle: assertion.response.userHandle ? bufToB64Url(assertion.response.userHandle) : ''
                    }
                  }
                })
              });
              if (verifyRes.ok) {
                window.location.replace(getCleanRedirectTarget());
                return;
              }
              var verifyErr = null;
              try { verifyErr = await verifyRes.json(); } catch (_) {}
              showError((verifyErr && verifyErr.message) || MSG_FAIL);
            } catch (err) {
              if (err && (err.name === 'NotAllowedError' || err.name === 'AbortError')) {
                showError(MSG_PK_CANCEL);
              } else {
                showError((err && err.message) || MSG_NET);
              }
            } finally {
              passkeyBtn.disabled = false;
              if (passkeyLabel) passkeyLabel.textContent = TXT_PK_BTN;
            }
          });
        }

        form.addEventListener('submit', async function (e) {
          e.preventDefault();
          clearError();
          var username = (userEl && userEl.value ? userEl.value : '').trim();
          var password = passEl && passEl.value ? passEl.value : '';
          var captchaAnswer = (captchaEl && captchaEl.value ? captchaEl.value : '').trim();
          var remember = !!(remEl && remEl.checked);
          var website = honeypotEl && honeypotEl.value ? honeypotEl.value : '';
          var usingCf = isUsingTurnstileNow();

          if (!password) {
            showError(MSG_EMPTY_PW);
            if (passEl) passEl.focus();
            return;
          }

          var turnstileInput = form.querySelector('[name="cf-turnstile-response"]');
          var turnstileToken = turnstileInput ? turnstileInput.value : '';

          if (usingCf) {
            if (!turnstileToken) {
              showError(MSG_CF_WAIT);
              return;
            }
          } else if (!captchaAnswer) {
            showError(MSG_EMPTY_CAP);
            if (captchaEl) captchaEl.focus();
            return;
          }

          if (submitBtn) submitBtn.disabled = true;
          if (submitLabel) submitLabel.textContent = TXT_LOADING;

          try {
            var powNonce = '';
            if (!usingCf) {
              if (!currentChallengeToken || !currentPowPromise) {
                await loadChallenge();
              }
              powNonce = currentPowPromise ? await currentPowPromise : '';
            }

            var res = await fetch('/auth/login', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                username: username,
                password: password,
                captchaAnswer: usingCf ? '' : captchaAnswer,
                challengeToken: usingCf ? '' : currentChallengeToken,
                powNonce: usingCf ? '' : powNonce,
                turnstileToken: turnstileToken,
                useLocalFallback: HAS_TURNSTILE && useLocalFallback,
                website: website,
                remember: remember
              })
            });
            if (res.ok) {
              window.location.replace(getCleanRedirectTarget());
              return;
            }
            var data = null;
            try { data = await res.json(); } catch (_) {}
            showError((data && data.message) || MSG_FAIL);
            if (!usingCf && (!data || !data.locked)) {
              loadChallenge();
            }
            if (window.turnstile && typeof window.turnstile.reset === 'function') {
              window.turnstile.reset();
            }
          } catch (_) {
            showError(MSG_NET);
            if (!usingCf) loadChallenge();
          } finally {
            if (submitBtn) submitBtn.disabled = false;
            if (submitLabel) submitLabel.textContent = TXT_SUBMIT;
          }
        });
      })();
    `;

    return (
        <Layout lang={lang} title={copy.pageTitle} description={copy.subtitle} minimalShell={true}>
            <div class="ss-shell">
                <header class="ss-hdr">
                    <div class="ss-hdr-in">
                        <a href="/" class="ss-brand">
                            <span class="ss-brand-box">
                                <img src="/favicon.ico" alt={`${APP_NAME} logo`} width="16" height="16" />
                            </span>
                            <span>{APP_NAME}</span>
                        </a>
                        <div class="ss-top-actions">
                            <a href={`/?lang=${nextLang}`} class="ss-top-btn">
                                {nextLangLabel}
                            </a>
                            <button
                                id="subsinker-theme-toggle"
                                type="button"
                                class="ss-top-btn"
                                aria-label={copy.toggleTheme}
                                title={copy.toggleTheme}
                            >
                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                                    <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />
                                </svg>
                            </button>
                        </div>
                    </div>
                </header>

                <main class="ss-main">
                    <div class="ss-card">
                        <div>
                            <div class="ss-badge">
                                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                                    <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                                </svg>
                                <span>{copy.badge}</span>
                            </div>
                            <h1 class="ss-h1">{copy.heading}</h1>
                            <p class="ss-sub">{copy.subtitle}</p>
                        </div>

                        {passkeySupported ? (
                            <div id="subsinker-passkey-box" class={`ss-pk-box${ssrHasPasskeys ? '' : ' hidden'}`}>
                                <button
                                    id="subsinker-passkey-login-btn"
                                    type="button"
                                    class="ss-pk-btn"
                                >
                                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                                        <path d="M12 10a2 2 0 0 0-2 2c0 1.02-.1 2.51-.26 4" />
                                        <path d="M14 13.12c0 2.38 0 6.38-1 8.88" />
                                        <path d="M17.29 21.02c.12-.6.43-2.3.5-3.02" />
                                        <path d="M2 12a10 10 0 0 1 18-6" />
                                        <path d="M2 16h.01" />
                                        <path d="M21.8 16c.2-2 .131-5.354 0-6" />
                                        <path d="M5 19.5C5.5 18 6 15 6 12a6 6 0 0 1 .34-2" />
                                        <path d="M8.65 22c.21-.66.45-1.32.57-2" />
                                        <path d="M9 6.8a6 6 0 0 1 9 5.2v2" />
                                    </svg>
                                    <span id="subsinker-passkey-login-label">{copy.passkeyBtn}</span>
                                    <span id="subsinker-passkey-ready-badge" class={`ss-pk-tag${ssrHasPasskeys ? '' : ' hidden'}`}>{copy.passkeyReadyBadge}</span>
                                </button>
                                <div class="ss-divider">
                                    <span>{copy.passkeyDivider}</span>
                                </div>
                            </div>
                        ) : null}

                        <form id="subsinker-login-form" method="post" action="/auth/login" class="ss-form" novalidate>
                            <div class="hidden" aria-hidden="true">
                                <input id="subsinker-website-hp" name="website" type="text" tabindex="-1" autocomplete="off" />
                            </div>

                            <div>
                                <label for="subsinker-username" class="ss-lbl">{copy.usernameLabel}</label>
                                <div class="ss-field">
                                    <span class="ss-icon-left">
                                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                                            <path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" />
                                            <circle cx="12" cy="7" r="4" />
                                        </svg>
                                    </span>
                                    <input
                                        id="subsinker-username"
                                        name="username"
                                        type="text"
                                        value={defaultUsername}
                                        autocomplete="username"
                                        class="ss-input ss-input-pl"
                                    />
                                </div>
                            </div>

                            <div>
                                <label for="subsinker-password" class="ss-lbl">{copy.passwordLabel}</label>
                                <div class="ss-field">
                                    <span class="ss-icon-left">
                                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                                            <rect width="18" height="11" x="3" y="11" rx="2" ry="2" />
                                            <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                                        </svg>
                                    </span>
                                    <input
                                        id="subsinker-password"
                                        name="password"
                                        type="password"
                                        placeholder={copy.passwordPlaceholder}
                                        autocomplete="current-password"
                                        required
                                        class="ss-input ss-input-pw"
                                    />
                                    <button
                                        id="subsinker-toggle-pw"
                                        type="button"
                                        aria-label={copy.showPassword}
                                        class="ss-pw-toggle"
                                    >
                                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                                            <path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z" />
                                            <circle cx="12" cy="12" r="3" />
                                        </svg>
                                    </button>
                                </div>
                            </div>

                            {useTurnstilePrimary ? (
                                <div id="subsinker-turnstile-wrap">
                                    <span class="ss-lbl">{copy.cfLabel}</span>
                                    <div class="ss-cf-box">
                                        <div class="cf-turnstile" data-sitekey={turnstileSiteKey} data-theme="auto"></div>
                                        {!turnstileStrict ? (
                                            <button id="subsinker-cf-fallback-btn" type="button" class="ss-link-btn">
                                                {copy.cfFallbackBtn}
                                            </button>
                                        ) : null}
                                    </div>
                                </div>
                            ) : null}

                            <div id="subsinker-local-captcha-wrap" class={useTurnstilePrimary ? 'hidden' : ''}>
                                <div class="ss-lbl-row">
                                    <label for="subsinker-captcha-answer" class="ss-lbl">{copy.captchaLabel}</label>
                                    <span id="subsinker-pow-status" class="ss-pow">
                                        {ssrToken ? copy.powComputing : copy.captchaLoading}
                                    </span>
                                </div>
                                <div class="ss-cap-row">
                                    <input
                                        id="subsinker-captcha-answer"
                                        name="captchaAnswer"
                                        type="text"
                                        inputmode="numeric"
                                        autocomplete="off"
                                        placeholder={copy.captchaPlaceholder}
                                        class="ss-input ss-input-mono"
                                    />
                                    <button
                                        id="subsinker-captcha-svg"
                                        type="button"
                                        title={copy.captchaRefreshTitle}
                                        class="ss-cap-btn"
                                    >
                                        {ssrSvg ? raw(ssrSvg) : copy.captchaLoading}
                                    </button>
                                </div>
                                {useTurnstilePrimary ? (
                                    <div style="margin-top:0.45rem;text-align:right;">
                                        <button id="subsinker-cf-back-btn" type="button" class="ss-link-btn">
                                            {copy.cfBackBtn}
                                        </button>
                                    </div>
                                ) : null}
                            </div>

                            <div>
                                <label class="ss-rem">
                                    <input id="subsinker-remember" name="remember" type="checkbox" checked />
                                    <span>
                                        <span class="ss-rem-title">{copy.rememberLabel}</span>
                                        <span class="ss-rem-hint">{copy.rememberHint}</span>
                                    </span>
                                </label>
                            </div>

                            <div id="subsinker-login-error" role="alert" class="ss-err hidden">
                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="flex-shrink:0;" aria-hidden="true">
                                    <circle cx="12" cy="12" r="10" />
                                    <line x1="12" x2="12" y1="8" y2="12" />
                                    <line x1="12" x2="12.01" y1="16" y2="16" />
                                </svg>
                                <span id="subsinker-login-error-text"></span>
                            </div>

                            <button id="subsinker-login-submit" type="submit" class="ss-submit">
                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                                    <path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4" />
                                    <polyline points="10 17 15 12 10 7" />
                                    <line x1="15" x2="3" y1="12" y2="12" />
                                </svg>
                                <span id="subsinker-login-submit-label">{copy.submitBtn}</span>
                            </button>
                        </form>

                        <details class="ss-details">
                            <summary>
                                <span>{copy.forgotSummary}</span>
                                <span>▾</span>
                            </summary>
                            <div style="margin-top:0.65rem;line-height:1.5;">
                                <div>{copy.forgotLocal}</div>
                                <code class="ss-code">cat .dev.vars</code>
                                <div>{copy.forgotReset}</div>
                                <code class="ss-code">npx wrangler secret put ADMIN_PASSWORD --config wrangler.private.toml --name sub</code>
                            </div>
                        </details>
                    </div>
                </main>
            </div>
            {useTurnstilePrimary ? raw(`<script src="${turnstileScriptUrl}" async defer></script>`) : null}
            {raw(`<script>${inlineScript}</script>`)}
        </Layout>
    );
};
