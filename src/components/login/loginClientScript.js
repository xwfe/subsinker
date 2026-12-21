// Zero-dependency client script for Passkey login, Turnstile challenge & SVG CAPTCHA + SHA-256 PoW
export function buildLoginInlineScript({ copy, useTurnstilePrimary, turnstileStrict, ssrToken, ssrDiff }) {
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

    return inlineScript;
}
