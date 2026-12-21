// Browser-side workspace virtual router, WebAuthn Passkey device manager & version checker
export function buildLayoutClientScript() {
  return `          function resolveWorkspaceFromLocation(fallbackWs) {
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
`;
}
