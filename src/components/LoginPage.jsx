/** @jsxRuntime automatic */
/** @jsxImportSource hono/jsx */
import { raw } from 'hono/html';
import { Layout } from './Layout.jsx';
import { APP_NAME } from '../constants.js';

export const LoginPage = ({ lang = 'zh-CN', defaultUsername = 'admin', turnstileSiteKey = '', passkeySupported = false }) => {
    const isEn = lang === 'en-US';
    const nextLang = isEn ? 'zh-CN' : 'en-US';
    const nextLangLabel = isEn ? '中文' : 'EN';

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
            captchaLabel: 'Security Verification',
            captchaPlaceholder: 'Result',
            captchaRefreshTitle: 'Click to refresh verification code',
            captchaLoading: 'Loading...',
            powReady: 'Browser PoW ready',
            powComputing: 'Computing PoW...',
            rememberLabel: 'Keep me signed in for 30 days on this browser',
            rememberHint: 'HttpOnly signed session + PoW & IP rate-limit protection · Rotating ADMIN_PASSWORD revokes all sessions.',
            submitBtn: 'Verify & Enter Workspace',
            submittingBtn: 'Verifying...',
            emptyPassword: 'Please enter your administrator password.',
            emptyCaptcha: 'Please enter the arithmetic verification result.',
            loginFailed: 'Verification or password incorrect.',
            networkFailed: 'Unable to reach server. Please try again.',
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
            rememberLabel: '本机记住登录状态（30 天免输密码）',
            rememberHint: '内置图形挑战 + SHA-256 算力证明 + IP 失败锁定保护；重置服务端密码后旧会话即刻失效。',
            submitBtn: '验证并进入工作台',
            submittingBtn: '正在安全校验…',
            emptyPassword: '请输入管理员密码。',
            emptyCaptcha: '请填写图形算术验证码结果。',
            loginFailed: '验证码或密码不正确，请核对后重试。',
            networkFailed: '网络请求失败，请稍后重试。',
            forgotSummary: '忘记之前的管理员密码？',
            forgotLocal: '1. 查看本机仓库根目录下的 .dev.vars 文件：',
            forgotReset: '2. 或直接在终端重置 Cloudflare 线上密码：',
            toggleTheme: '切换明暗主题'
        };

    const turnstileScriptUrl = ['https:', '', 'challenges.cloudflare.com', 'turnstile', 'v0', 'api.js'].join('/');

    const inlineScript = `
      (function () {
        var form = document.getElementById('subsinker-login-form');
        if (!form) return;
        var userEl = document.getElementById('subsinker-username');
        var passEl = document.getElementById('subsinker-password');
        var captchaEl = document.getElementById('subsinker-captcha-answer');
        var captchaBox = document.getElementById('subsinker-captcha-svg');
        var powBadge = document.getElementById('subsinker-pow-status');
        var honeypotEl = document.getElementById('subsinker-website-hp');
        var remEl = document.getElementById('subsinker-remember');
        var toggleBtn = document.getElementById('subsinker-toggle-pw');
        var toggleIcon = document.getElementById('subsinker-toggle-pw-icon');
        var errBox = document.getElementById('subsinker-login-error');
        var errText = document.getElementById('subsinker-login-error-text');
        var submitBtn = document.getElementById('subsinker-login-submit');
        var submitLabel = document.getElementById('subsinker-login-submit-label');
        var passkeyBox = document.getElementById('subsinker-passkey-box');
        var passkeyBtn = document.getElementById('subsinker-passkey-login-btn');
        var passkeyLabel = document.getElementById('subsinker-passkey-login-label');
        var passkeyBadge = document.getElementById('subsinker-passkey-ready-badge');

        var MSG_EMPTY_PW = ${JSON.stringify(copy.emptyPassword)};
        var TXT_PK_BTN = ${JSON.stringify(copy.passkeyBtn)};
        var TXT_PK_WAIT = ${JSON.stringify(copy.passkeyVerifying)};
        var MSG_PK_UNSUP = ${JSON.stringify(copy.passkeyUnsupported)};
        var MSG_PK_CANCEL = ${JSON.stringify(copy.passkeyCanceled)};
        var MSG_EMPTY_CAP = ${JSON.stringify(copy.emptyCaptcha)};
        var MSG_FAIL = ${JSON.stringify(copy.loginFailed)};
        var MSG_NET = ${JSON.stringify(copy.networkFailed)};
        var TXT_SUBMIT = ${JSON.stringify(copy.submitBtn)};
        var TXT_LOADING = ${JSON.stringify(copy.submittingBtn)};
        var TXT_POW_WORK = ${JSON.stringify(copy.powComputing)};
        var TXT_POW_OK = ${JSON.stringify(copy.powReady)};

        var currentChallengeToken = '';
        var currentPowDifficulty = 12;
        var currentPowPromise = null;
        var challengeEpoch = 0;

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
          try {
            var res = await fetch('/auth/challenge', { cache: 'no-store' });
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
            currentPowPromise = solvePow(currentChallengeToken, currentPowDifficulty, myEpoch);
          } catch (_) {
            showError(MSG_NET);
          }
        }

        if (captchaBox) {
          captchaBox.addEventListener('click', function () {
            clearError();
            loadChallenge();
          });
        }

        if (toggleBtn && passEl) {
          toggleBtn.addEventListener('click', function () {
            var nextType = passEl.type === 'password' ? 'text' : 'password';
            passEl.type = nextType;
            if (toggleIcon) {
              toggleIcon.className = nextType === 'password' ? 'fas fa-eye text-xs' : 'fas fa-eye-slash text-xs';
            }
            passEl.focus();
          });
        }

        if (passEl) {
          passEl.addEventListener('input', clearError);
          setTimeout(function () { passEl.focus(); }, 40);
        }
        if (captchaEl) {
          captchaEl.addEventListener('input', clearError);
        }

        function b64UrlToBuf(b64) {
          var s = String(b64 || '').replace(/-/g, '+').replace(/_/g, '/');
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
          return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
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
                window.location.replace(window.location.pathname + window.location.search);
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

        loadChallenge();

        form.addEventListener('submit', async function (e) {
          e.preventDefault();
          clearError();
          var username = (userEl && userEl.value ? userEl.value : '').trim();
          var password = passEl && passEl.value ? passEl.value : '';
          var captchaAnswer = (captchaEl && captchaEl.value ? captchaEl.value : '').trim();
          var remember = !!(remEl && remEl.checked);
          var website = honeypotEl && honeypotEl.value ? honeypotEl.value : '';

          if (!password) {
            showError(MSG_EMPTY_PW);
            if (passEl) passEl.focus();
            return;
          }
          if (!captchaAnswer) {
            showError(MSG_EMPTY_CAP);
            if (captchaEl) captchaEl.focus();
            return;
          }

          if (submitBtn) submitBtn.disabled = true;
          if (submitLabel) submitLabel.textContent = TXT_LOADING;

          try {
            if (!currentChallengeToken || !currentPowPromise) {
              await loadChallenge();
            }
            var powNonce = currentPowPromise ? await currentPowPromise : '';
            var turnstileInput = form.querySelector('[name="cf-turnstile-response"]');
            var turnstileToken = turnstileInput ? turnstileInput.value : '';

            var res = await fetch('/auth/login', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                username: username,
                password: password,
                captchaAnswer: captchaAnswer,
                challengeToken: currentChallengeToken,
                powNonce: powNonce,
                turnstileToken: turnstileToken,
                website: website,
                remember: remember
              })
            });
            if (res.ok) {
              window.location.replace(window.location.pathname + window.location.search);
              return;
            }
            var data = null;
            try { data = await res.json(); } catch (_) {}
            showError((data && data.message) || MSG_FAIL);
            // Every challenge token is single-use; automatically issue a fresh one after any failure
            if (!data || !data.locked) {
              loadChallenge();
            }
            if (window.turnstile && typeof window.turnstile.reset === 'function') {
              window.turnstile.reset();
            }
          } catch (_) {
            showError(MSG_NET);
            loadChallenge();
          } finally {
            if (submitBtn) submitBtn.disabled = false;
            if (submitLabel) submitLabel.textContent = TXT_SUBMIT;
          }
        });
      })();
    `;

    return (
        <Layout lang={lang} title={copy.pageTitle} description={copy.subtitle}>
            <div class="min-h-screen flex flex-col">
                <header class="h-14 border-b border-slate-200/70 dark:border-slate-800/80 bg-white/70 dark:bg-[#090d16]/75 backdrop-blur-xl">
                    <div class="max-w-4xl mx-auto px-4 sm:px-6 h-full flex items-center justify-between">
                        <a href="/" class="flex items-center gap-2.5 text-sm font-semibold text-slate-900 dark:text-white">
                            <span class="w-7 h-7 rounded-lg bg-slate-900 dark:bg-white/10 border border-slate-800 dark:border-white/10 flex items-center justify-center shadow-sm">
                                <img src="/favicon.ico" alt={`${APP_NAME} logo`} class="w-4 h-4" />
                            </span>
                            <span class="tracking-tight text-base font-semibold">{APP_NAME}</span>
                        </a>
                        <div class="flex items-center gap-1.5">
                            <a
                                href={`/?lang=${nextLang}`}
                                class="px-2.5 py-1 text-[11px] font-mono font-medium text-slate-500 dark:text-slate-400 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800/80 hover:text-slate-900 dark:hover:text-white transition-colors"
                            >
                                {nextLangLabel}
                            </a>
                            <button
                                type="button"
                                class="w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-white dark:hover:bg-slate-800/80 transition-colors"
                                x-on:click="toggleDarkMode()"
                                aria-label={copy.toggleTheme}
                            >
                                <i class="fas text-xs" x-bind:class="darkMode ? 'fa-sun' : 'fa-moon'"></i>
                            </button>
                        </div>
                    </div>
                </header>

                <main class="flex-1 flex items-center justify-center px-4 py-10">
                    <div class="w-full max-w-md">
                        <div class="bg-white/90 dark:bg-slate-900/85 backdrop-blur-xl border border-slate-200/80 dark:border-slate-800/90 rounded-2xl shadow-xl shadow-slate-900/5 dark:shadow-black/40 p-6 sm:p-8">
                            <div class="flex flex-col items-start mb-6">
                                <div class="inline-flex items-center gap-2 px-2.5 py-1 rounded-full text-[11px] font-semibold tracking-wide bg-primary-50/90 dark:bg-primary-950/70 text-primary-700 dark:text-primary-300 border border-primary-200/70 dark:border-primary-800/60 mb-3.5">
                                    <i class="fas fa-shield-halved text-[10px]"></i>
                                    <span>{copy.badge}</span>
                                </div>
                                <h1 class="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
                                    {copy.heading}
                                </h1>
                                <p class="mt-1.5 text-xs sm:text-sm text-slate-500 dark:text-slate-400 leading-relaxed">
                                    {copy.subtitle}
                                </p>
                            </div>

                            {passkeySupported ? (
                                <div id="subsinker-passkey-box" class="hidden mb-4 space-y-3.5">
                                    <button
                                        id="subsinker-passkey-login-btn"
                                        type="button"
                                        class="w-full py-2.5 px-4 rounded-xl bg-primary-600 hover:bg-primary-500 text-white text-sm font-semibold shadow-sm transition-all flex items-center justify-center gap-2 disabled:opacity-60 disabled:cursor-not-allowed"
                                    >
                                        <i class="fas fa-fingerprint text-sm"></i>
                                        <span id="subsinker-passkey-login-label">{copy.passkeyBtn}</span>
                                        <span id="subsinker-passkey-ready-badge" class="hidden px-1.5 py-0.5 rounded text-[10px] font-mono bg-white/20 text-white">{copy.passkeyReadyBadge}</span>
                                    </button>
                                    <div class="flex items-center gap-3 text-[11px] text-slate-400 dark:text-slate-500">
                                        <div class="h-px flex-1 bg-slate-200/80 dark:bg-slate-800"></div>
                                        <span>{copy.passkeyDivider}</span>
                                        <div class="h-px flex-1 bg-slate-200/80 dark:bg-slate-800"></div>
                                    </div>
                                </div>
                            ) : null}

                            <form id="subsinker-login-form" class="space-y-4" novalidate>
                                {/* Hidden honeypot field against automated bot form-fillers */}
                                <div class="hidden" aria-hidden="true">
                                    <input id="subsinker-website-hp" name="website" type="text" tabindex="-1" autocomplete="off" />
                                </div>

                                <div>
                                    <label for="subsinker-username" class="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                                        {copy.usernameLabel}
                                    </label>
                                    <div class="relative">
                                        <span class="absolute inset-y-0 left-0 pl-3.5 flex items-center text-slate-400 dark:text-slate-500 pointer-events-none">
                                            <i class="fas fa-user text-xs"></i>
                                        </span>
                                        <input
                                            id="subsinker-username"
                                            name="username"
                                            type="text"
                                            value={defaultUsername}
                                            autocomplete="username"
                                            class="w-full pl-9 pr-3.5 py-2.5 text-sm rounded-xl bg-slate-50/90 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-primary-500/30 focus:border-primary-500 transition-all"
                                        />
                                    </div>
                                </div>

                                <div>
                                    <label for="subsinker-password" class="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                                        {copy.passwordLabel}
                                    </label>
                                    <div class="relative">
                                        <span class="absolute inset-y-0 left-0 pl-3.5 flex items-center text-slate-400 dark:text-slate-500 pointer-events-none">
                                            <i class="fas fa-key text-xs"></i>
                                        </span>
                                        <input
                                            id="subsinker-password"
                                            name="password"
                                            type="password"
                                            placeholder={copy.passwordPlaceholder}
                                            autocomplete="current-password"
                                            required
                                            class="w-full pl-9 pr-10 py-2.5 text-sm rounded-xl bg-slate-50/90 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-primary-500/30 focus:border-primary-500 transition-all font-mono"
                                        />
                                        <button
                                            id="subsinker-toggle-pw"
                                            type="button"
                                            aria-label={copy.showPassword}
                                            class="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition-colors"
                                        >
                                            <i id="subsinker-toggle-pw-icon" class="fas fa-eye text-xs"></i>
                                        </button>
                                    </div>
                                </div>

                                <div>
                                    <div class="flex items-center justify-between mb-1.5">
                                        <label for="subsinker-captcha-answer" class="block text-xs font-medium text-slate-700 dark:text-slate-300">
                                            {copy.captchaLabel}
                                        </label>
                                        <span id="subsinker-pow-status" class="text-[11px] font-mono text-emerald-600 dark:text-emerald-400">
                                            {copy.captchaLoading}
                                        </span>
                                    </div>
                                    <div class="flex items-center gap-2.5">
                                        <input
                                            id="subsinker-captcha-answer"
                                            name="captchaAnswer"
                                            type="text"
                                            inputmode="numeric"
                                            autocomplete="off"
                                            placeholder={copy.captchaPlaceholder}
                                            required
                                            class="flex-1 min-w-0 px-3.5 py-2.5 text-sm font-mono rounded-xl bg-slate-50/90 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-primary-500/30 focus:border-primary-500 transition-all"
                                        />
                                        <button
                                            id="subsinker-captcha-svg"
                                            type="button"
                                            title={copy.captchaRefreshTitle}
                                            class="shrink-0 w-[164px] h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 overflow-hidden flex items-center justify-center text-[11px] text-slate-400 hover:border-primary-400 transition-colors cursor-pointer"
                                        >
                                            {copy.captchaLoading}
                                        </button>
                                    </div>
                                </div>

                                {turnstileSiteKey ? (
                                    <div class="pt-1 flex justify-center">
                                        <div class="cf-turnstile" data-sitekey={turnstileSiteKey}></div>
                                    </div>
                                ) : null}

                                <div class="pt-0.5">
                                    <label class="flex items-start gap-2.5 cursor-pointer select-none">
                                        <input
                                            id="subsinker-remember"
                                            name="remember"
                                            type="checkbox"
                                            checked
                                            class="mt-0.5 w-4 h-4 rounded border-slate-300 dark:border-slate-700 text-primary-600 focus:ring-primary-500/30 bg-white dark:bg-slate-900"
                                        />
                                        <span class="text-xs text-slate-700 dark:text-slate-300 leading-snug">
                                            <span class="font-medium block">{copy.rememberLabel}</span>
                                            <span class="text-[11px] text-slate-400 dark:text-slate-500 mt-0.5 block">{copy.rememberHint}</span>
                                        </span>
                                    </label>
                                </div>

                                <div
                                    id="subsinker-login-error"
                                    role="alert"
                                    class="hidden flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200/80 dark:border-rose-900/70 text-xs text-rose-700 dark:text-rose-300"
                                >
                                    <i class="fas fa-circle-exclamation text-rose-500 shrink-0"></i>
                                    <span id="subsinker-login-error-text"></span>
                                </div>

                                <button
                                    id="subsinker-login-submit"
                                    type="submit"
                                    class="w-full py-2.5 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-primary-600 dark:hover:bg-primary-500 text-white text-sm font-semibold shadow-sm transition-all flex items-center justify-center gap-2 disabled:opacity-60 disabled:cursor-not-allowed"
                                >
                                    <i class="fas fa-arrow-right-to-bracket text-xs"></i>
                                    <span id="subsinker-login-submit-label">{copy.submitBtn}</span>
                                </button>
                            </form>

                            <details class="mt-5 pt-4 border-t border-slate-200/70 dark:border-slate-800/80 text-xs text-slate-500 dark:text-slate-400 group">
                                <summary class="cursor-pointer font-medium text-slate-600 dark:text-slate-300 hover:text-primary-600 dark:hover:text-primary-400 transition-colors list-none flex items-center justify-between">
                                    <span>{copy.forgotSummary}</span>
                                    <i class="fas fa-chevron-down text-[10px] opacity-70 transition-transform group-open:rotate-180"></i>
                                </summary>
                                <div class="mt-2.5 space-y-2 text-[11px] leading-relaxed">
                                    <p>{copy.forgotLocal}</p>
                                    <code class="block px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-950/90 text-slate-700 dark:text-slate-300 font-mono break-all">
                                        cat .dev.vars
                                    </code>
                                    <p>{copy.forgotReset}</p>
                                    <code class="block px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-950/90 text-slate-700 dark:text-slate-300 font-mono break-all">
                                        npx wrangler secret put ADMIN_PASSWORD --config wrangler.private.toml --name sub
                                    </code>
                                </div>
                            </details>
                        </div>
                    </div>
                </main>
            </div>
            {turnstileSiteKey ? raw(`<script src="${turnstileScriptUrl}" async defer></script>`) : null}
            {raw(`<script>${inlineScript}</script>`)}
        </Layout>
    );
};
