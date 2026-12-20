import { beforeEach, describe, expect, it } from 'vitest';
import yaml from 'js-yaml';
import { createApp } from '../src/app/createApp.jsx';
import {
    issueSignedChallenge,
    resetAuthSecurityStateForTest,
    verifyProofOfWork
} from '../src/app/privateAccess.js';
import { MemoryKVAdapter } from '../src/adapters/kv/memoryKv.js';
import { createCloudflareRuntime } from '../src/runtime/cloudflare.js';

const origin = 'https://example.com';
const password = 'test-only-not-a-real-password-123456789';
const authorization = `Basic ${btoa(`admin:${password}`)}`;
const node = 'hy2://test-only@node.example.com:443#Test';

const createPrivateApp = (options = {}) => createApp({
    kv: new MemoryKVAdapter(),
    config: { privateMode: true, adminPassword: password, ...options }
});

const conversionUrl = (input = node) => {
    const url = new URL('/clash', origin);
    url.searchParams.set('config', input);
    return url.toString();
};

const save = (app, payload = { url: conversionUrl() }, extraHeaders = {}) => app.request(`${origin}/shorten-v2`, {
    method: 'POST',
    headers: { Authorization: authorization, 'Content-Type': 'application/json', Origin: origin, ...extraHeaders },
    body: JSON.stringify(payload)
});

async function buildSolvedProof(adminPassword, {
    adminUsername = 'admin',
    clientIp = 'local',
    answer = '25',
    difficulty = 8
} = {}) {
    const issued = await issueSignedChallenge(
        { adminUsername, adminPassword },
        { clientIp, answer, difficulty }
    );
    let nonce = 0;
    while (true) {
        const candidate = nonce.toString(36);
        if (await verifyProofOfWork(issued.challengeToken, candidate, difficulty)) {
            return {
                challengeToken: issued.challengeToken,
                captchaAnswer: answer,
                powNonce: candidate
            };
        }
        nonce++;
    }
}

beforeEach(() => {
    resetAuthSecurityStateForTest();
});

describe('Private deployment & multi-layer anti-attack verification', () => {
    it('renders the default Chinese custom login page on / without triggering browser native Basic Auth popup', async () => {
        const response = await createPrivateApp().request(`${origin}/`);
        expect(response.status).toBe(401);
        expect(response.headers.get('www-authenticate')).toBeNull();
        expect(response.headers.get('cache-control')).toBe('no-store');
        const html = await response.text();
        expect(html).toContain('<html lang="zh-CN"');
        expect(html).toContain('id="subsinker-login-form"');
        expect(html).toContain('私有订阅聚合工作台');
        expect(html).toContain('人机安全验证');
    });

    it('serves pure vector-path SVG captcha challenges without <text> tags', async () => {
        const app = createPrivateApp();
        const res = await app.request(`${origin}/auth/challenge`);
        expect(res.status).toBe(200);
        const data = await res.json();
        expect(data.ok).toBe(true);
        expect(data.svg).toContain('<svg');
        expect(data.svg).toContain('<path');
        expect(data.svg).not.toContain('<text');
        expect(data.challengeToken.split('.')).toHaveLength(5);
        expect(data.powDifficulty).toBeGreaterThanOrEqual(8);
    });

    it.each(['/clash', '/singbox', '/xray', '/surge', '/resolve', '/shorten-v2'])('protects %s without WWW-Authenticate popup header', async (path) => {
        const response = await createPrivateApp().request(`${origin}${path}`);
        expect(response.status).toBe(401);
        expect(response.headers.get('www-authenticate')).toBeNull();
    });

    it('blocks missing captcha, single-use replay, honeypot bots, oversized payloads, and enforces 5-strike IP lockout', async () => {
        const app = createPrivateApp();
        const attackerIp = '203.0.113.77';

        // 1. Missing captcha/PoW is rejected even when password is correct
        const noCaptcha = await app.request(`${origin}/auth/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Origin: origin, 'CF-Connecting-IP': '203.0.113.10' },
            body: JSON.stringify({ username: 'admin', password, remember: true })
        });
        expect(noCaptcha.status).toBe(400);

        // 2. Honeypot trap blocks automated form-fillers
        const proofHp = await buildSolvedProof(password, { clientIp: '203.0.113.11' });
        const honeypotHit = await app.request(`${origin}/auth/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Origin: origin, 'CF-Connecting-IP': '203.0.113.11' },
            body: JSON.stringify({ username: 'admin', password, website: 'http://spam.bot', ...proofHp })
        });
        expect(honeypotHit.status).toBe(400);

        // 3. Oversized login body is rejected with 413
        const oversized = await app.request(`${origin}/auth/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Origin: origin, 'CF-Connecting-IP': '203.0.113.12' },
            body: JSON.stringify({ username: 'admin', password: 'x'.repeat(10000) })
        });
        expect(oversized.status).toBe(413);

        // 4. Single-use challenge token cannot be replayed after a failed password attempt
        const singleUseProof = await buildSolvedProof(password, { clientIp: '203.0.113.13' });
        const firstTry = await app.request(`${origin}/auth/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Origin: origin, 'CF-Connecting-IP': '203.0.113.13' },
            body: JSON.stringify({ username: 'admin', password: 'wrong', ...singleUseProof })
        });
        expect(firstTry.status).toBe(401);

        const replayedTry = await app.request(`${origin}/auth/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Origin: origin, 'CF-Connecting-IP': '203.0.113.13' },
            body: JSON.stringify({ username: 'admin', password, ...singleUseProof })
        });
        expect(replayedTry.status).toBe(400);

        // 5. 5 consecutive failures from the same IP lock out that IP with HTTP 429
        for (let i = 0; i < 5; i++) {
            const p = await buildSolvedProof(password, { clientIp: attackerIp });
            const r = await app.request(`${origin}/auth/login`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', Origin: origin, 'CF-Connecting-IP': attackerIp },
                body: JSON.stringify({ username: 'admin', password: `wrong-${i}`, ...p })
            });
            expect(r.status).toBe(401);
        }

        const validProofWhileLocked = await buildSolvedProof(password, { clientIp: attackerIp });
        const lockedRes = await app.request(`${origin}/auth/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Origin: origin, 'CF-Connecting-IP': attackerIp },
            body: JSON.stringify({ username: 'admin', password, ...validProofWhileLocked })
        });
        expect(lockedRes.status).toBe(429);
        expect(lockedRes.headers.get('retry-after')).toBeTruthy();
    });

    it('authenticates with solved challenge + PoW, issues 30-day HttpOnly cookie, revokes on password rotation, and logs out', async () => {
        const app = createPrivateApp();
        const clientIp = '198.51.100.20';

        const crossOriginLogin = await app.request(`${origin}/auth/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Origin: 'https://evil.example' },
            body: JSON.stringify({ username: 'admin', password })
        });
        expect(crossOriginLogin.status).toBe(403);

        const proof = await buildSolvedProof(password, { clientIp });
        const goodLogin = await app.request(`${origin}/auth/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Origin: origin, 'CF-Connecting-IP': clientIp },
            body: JSON.stringify({ username: 'admin', password, remember: true, ...proof })
        });
        expect(goodLogin.status).toBe(200);
        const setCookie = goodLogin.headers.get('set-cookie') || '';
        expect(setCookie).toContain('subsinker_session=');
        expect(setCookie).toContain('HttpOnly');
        expect(setCookie).toContain('SameSite=Lax');
        expect(setCookie).toContain('Secure');
        expect(setCookie).toContain('Max-Age=2592000');

        const cookiePair = setCookie.split(';')[0];

        const homeRes = await app.request(`${origin}/`, { headers: { Cookie: cookiePair } });
        expect(homeRes.status).toBe(200);
        const homeHtml = await homeRes.text();
        expect(homeHtml).toContain('多协议异构订阅聚合中心');
        expect(homeHtml).toContain('动态过滤到期/流量提示占位节点');
        expect(homeHtml).toContain('/auth/logout');

        const shortenRes = await app.request(`${origin}/shorten-v2`, {
            method: 'POST',
            headers: { Cookie: cookiePair, 'Content-Type': 'application/json', Origin: origin },
            body: JSON.stringify({ url: conversionUrl() })
        });
        expect(shortenRes.status).toBe(200);

        const tampered = cookiePair.slice(0, -2) + (cookiePair.endsWith('aa') ? 'bb' : 'aa');
        expect((await app.request(`${origin}/`, { headers: { Cookie: tampered } })).status).toBe(401);

        const rotatedApp = createPrivateApp({ adminPassword: 'brand-new-rotated-password-987654321' });
        expect((await rotatedApp.request(`${origin}/`, { headers: { Cookie: cookiePair } })).status).toBe(401);

        const logoutRes = await app.request(`${origin}/auth/logout`, {
            method: 'POST',
            headers: { Cookie: cookiePair, 'Content-Type': 'application/json', Origin: origin },
            body: '{}'
        });
        expect(logoutRes.status).toBe(200);
        expect(logoutRes.headers.get('set-cookie')).toContain('Max-Age=0');
    });

    it('serves the Chinese management page with valid Basic Auth credentials for CLI scripts', async () => {
        const response = await createPrivateApp().request(origin, { headers: { Authorization: authorization } });
        expect(response.status).toBe(200);
        expect(await response.text()).toContain('<html lang="zh-CN"');
        expect(response.headers.get('cache-control')).toBe('no-store');
        expect(response.headers.get('referrer-policy')).toBe('no-referrer');
    });

    it('rejects incorrect Basic Auth credentials and locks out after 5 Basic Auth brute-force attempts', async () => {
        const app = createPrivateApp();
        const ip = '203.0.113.99';
        for (let i = 0; i < 5; i++) {
            const r = await app.request(origin, {
                headers: { Authorization: `Basic ${btoa(`admin:wrong-${i}`)}`, 'CF-Connecting-IP': ip }
            });
            expect(r.status).toBe(401);
        }
        const locked = await app.request(origin, {
            headers: { Authorization: authorization, 'CF-Connecting-IP': ip }
        });
        expect(locked.status).toBe(429);
    });

    it.each(['/', '/c/12345678901234567890123456789012'])('fails closed without a password: %s', async (path) => {
        const response = await createPrivateApp({ adminPassword: '' }).request(`${origin}${path}`);
        expect(response.status).toBe(503);
    });

    it('refuses unauthenticated short-link creation', async () => {
        const response = await save(createPrivateApp(), undefined, { Authorization: '' });
        expect(response.status).toBe(401);
    });

    it('requires authentication for config writes', async () => {
        const response = await createPrivateApp().request(`${origin}/config`, {
            method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}'
        });
        expect(response.status).toBe(401);
    });

    it('rejects cross-origin writes even with valid credentials', async () => {
        const response = await save(createPrivateApp(), undefined, { Origin: 'https://attacker.example' });
        expect(response.status).toBe(403);
    });

    it('rejects cross-site fetches and non-JSON requests', async () => {
        expect((await save(createPrivateApp(), undefined, { 'Sec-Fetch-Site': 'cross-site' })).status).toBe(403);
        expect((await save(createPrivateApp(), undefined, { 'Content-Type': 'text/plain' })).status).toBe(415);
    });

    it('disables the old GET write endpoint', async () => {
        const response = await createPrivateApp().request(`${origin}/shorten-v2?url=${encodeURIComponent(conversionUrl())}`, {
            headers: { Authorization: authorization }
        });
        expect(response.status).toBe(405);
        expect(response.headers.get('allow')).toBe('POST');
    });

    it.each(['short', 'a'.repeat(23), 'a'.repeat(129), '../' + 'a'.repeat(32), 123])('rejects an unsafe subscription code: %s', async (shortCode) => {
        expect((await save(createPrivateApp(), { url: conversionUrl(), shortCode })).status).toBe(400);
    });

    it('serves a random short link without admin auth, redirects, or query overrides, and honors persisted dynamic node filters', async () => {
        const app = createPrivateApp();
        const multiNodes = [
            'hy2://test-only@node.example.com:443#%E5%89%A9%E4%BD%99%E6%B5%81%E9%87%8F%200GB',
            'hy2://dead-only@dead.example.com:443#Dead-Node-01',
            'hy2://good-only@good.example.com:443#Good-Node-01'
        ].join('\n');
        const filteredUrl = new URL('/clash', origin);
        filteredUrl.searchParams.set('config', multiNodes);
        filteredUrl.searchParams.set('clash_mode', 'inline');
        filteredUrl.searchParams.set('filter_info_nodes', 'true');
        filteredUrl.searchParams.set('exclude', 'exact:Dead-Node-01');

        const saved = await save(app, { url: filteredUrl.toString() });
        expect(saved.status).toBe(200);
        const code = await saved.text();
        expect(code).toMatch(/^[a-f0-9]{32}$/);

        const response = await app.request(`${origin}/c/${code}?config=ignored&lang=en-US`);
        expect(response.status).toBe(200);
        expect(response.headers.get('location')).toBeNull();
        expect(response.headers.get('cache-control')).toBe('no-store');
        const config = yaml.load(await response.text());
        expect(config.proxies.map(p => p.name)).toEqual(['Good-Node-01']);

        const base64 = await app.request(`${origin}/x/${code}`);
        expect(base64.status).toBe(200);
        const decodedXray = atob(await base64.text());
        expect(decodedXray).toContain('Good-Node-01');
        expect(decodedXray).not.toContain('Dead-Node-01');
    });

    it('updates the same subscription only after administrator authentication', async () => {
        const app = createPrivateApp();
        const first = await save(app);
        const code = await first.text();
        const payload = { url: conversionUrl(node.replace('#Test', '#Updated')), shortCode: code };
        expect((await save(app, payload, { Authorization: '' })).status).toBe(401);
        const unchanged = await app.request(`${origin}/c/${code}`);
        expect(yaml.load(await unchanged.text()).proxies[0].name).toBe('Test');
        expect((await save(app, payload)).status).toBe(200);
        const updated = await app.request(`${origin}/c/${code}`);
        expect(yaml.load(await updated.text()).proxies[0].name).toBe('Updated');
    });

    it('rejects malformed JSON without a server error', async () => {
        const response = await createPrivateApp().request(`${origin}/shorten-v2`, {
            method: 'POST', headers: { Authorization: authorization, 'Content-Type': 'application/json' }, body: '{'
        });
        expect(response.status).toBe(400);
    });

    it('maps Cloudflare environment secrets into private mode', () => {
        const runtime = createCloudflareRuntime({ PRIVATE_MODE: 'true', ADMIN_USERNAME: 'owner', ADMIN_PASSWORD: password });
        expect(runtime.config).toEqual({ privateMode: true, adminUsername: 'owner', adminPassword: password });
    });

    it('SSR-inlines the SVG captcha into LoginPage with zero external CDN blocking scripts', async () => {
        const res = await createPrivateApp().request(`${origin}/`);
        expect(res.status).toBe(401);
        const html = await res.text();
        // Initial SVG captcha is already rendered inside the first HTML response (zero XHR wait)
        expect(html).toContain('aria-label="安全算术验证码"');
        expect(html).not.toContain('subsinker-editor.js');
        expect(html).not.toContain('subsinker-converter.js');
        expect(html).not.toContain('js-yaml.min.js');
    });

    it('replaces arithmetic SVG captcha + PoW with Cloudflare Turnstile when configured, with optional emergency fallback', async () => {
        const app = createPrivateApp({
            turnstileSiteKey: '0x4AAAAAA_test_site_key',
            turnstileSecretKey: '0x4AAAAAA_test_secret_key'
        });

        const pageRes = await app.request(`${origin}/`);
        expect(pageRes.status).toBe(401);
        const html = await pageRes.text();
        expect(html).toContain('cf-turnstile');
        expect(html).toContain('data-sitekey="0x4AAAAAA_test_site_key"');
        expect(html).toContain('id="subsinker-local-captcha-wrap" class="hidden"');

        const origFetch = globalThis.fetch;
        try {
            globalThis.fetch = async (url, init) => {
                if (String(url).includes('/turnstile/v0/siteverify')) {
                    const parsed = JSON.parse(init.body);
                    return Response.json({
                        success: parsed.response === 'valid-cf-turnstile-token'
                    });
                }
                return origFetch(url, init);
            };

            // 1. Valid Cloudflare Turnstile token logs in WITHOUT arithmetic captchaAnswer or powNonce!
            const cfLogin = await app.request(`${origin}/auth/login`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', Origin: origin, 'CF-Connecting-IP': '198.51.100.88' },
                body: JSON.stringify({
                    username: 'admin',
                    password,
                    turnstileToken: 'valid-cf-turnstile-token',
                    remember: true
                })
            });
            expect(cfLogin.status).toBe(200);
            expect(cfLogin.headers.get('set-cookie')).toContain('subsinker_session=');

            // 2. Invalid Turnstile token is rejected
            const badCf = await app.request(`${origin}/auth/login`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', Origin: origin, 'CF-Connecting-IP': '198.51.100.89' },
                body: JSON.stringify({
                    username: 'admin',
                    password,
                    turnstileToken: 'invalid-token'
                })
            });
            expect(badCf.status).toBe(400);

            // 3. Break-glass local fallback works when turnstileStrict is false, and is blocked when turnstileStrict is true
            const fallbackProof = await buildSolvedProof(password, { clientIp: '198.51.100.90' });
            const fallbackOk = await app.request(`${origin}/auth/login`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', Origin: origin, 'CF-Connecting-IP': '198.51.100.90' },
                body: JSON.stringify({
                    username: 'admin',
                    password,
                    useLocalFallback: true,
                    ...fallbackProof
                })
            });
            expect(fallbackOk.status).toBe(200);

            const strictApp = createPrivateApp({
                turnstileSiteKey: '0x4AAAAAA_test_site_key',
                turnstileSecretKey: '0x4AAAAAA_test_secret_key',
                turnstileStrict: true
            });
            const strictProof = await buildSolvedProof(password, { clientIp: '198.51.100.91' });
            const strictBlocked = await strictApp.request(`${origin}/auth/login`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', Origin: origin, 'CF-Connecting-IP': '198.51.100.91' },
                body: JSON.stringify({
                    username: 'admin',
                    password,
                    useLocalFallback: true,
                    ...strictProof
                })
            });
            expect(strictBlocked.status).toBe(400);
        } finally {
            globalThis.fetch = origFetch;
        }
    });

    it('emits syntactically valid inline <script> blocks across LoginPage (401) and authenticated workspaces (200) and uses POST form fallback', async () => {
        const app = createPrivateApp();

        const loginRes = await app.request(`${origin}/`);
        expect(loginRes.status).toBe(401);
        const loginHtml = await loginRes.text();
        expect(loginHtml).toContain('method="post" action="/auth/login"');

        const authRes = await app.request(`${origin}/`, { headers: { Authorization: authorization } });
        expect(authRes.status).toBe(200);
        const workspaceHtml = await authRes.text();

        const extractInlineScripts = (html) => {
            const scripts = [];
            const re = /<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi;
            let m;
            while ((m = re.exec(html)) !== null) {
                if (m[1] && m[1].trim()) scripts.push(m[1]);
            }
            return scripts;
        };

        const loginScripts = extractInlineScripts(loginHtml);
        expect(loginScripts.length).toBeGreaterThanOrEqual(2);
        for (const code of loginScripts) {
            expect(() => new Function(code)).not.toThrow();
        }

        const wsScripts = extractInlineScripts(workspaceHtml);
        expect(wsScripts.length).toBeGreaterThanOrEqual(2);
        for (const code of wsScripts) {
            expect(() => new Function(code)).not.toThrow();
        }
    });
});
