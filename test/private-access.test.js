import { describe, expect, it } from 'vitest';
import yaml from 'js-yaml';
import { createApp } from '../src/app/createApp.jsx';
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

describe('Private deployment', () => {
    it.each(['/', '/clash', '/singbox', '/xray', '/surge', '/resolve', '/shorten-v2'])('protects %s', async (path) => {
        const response = await createPrivateApp().request(`${origin}${path}`);
        expect(response.status).toBe(401);
        expect(response.headers.get('www-authenticate')).toContain('Basic');
    });

    it('serves the Chinese management page with valid credentials', async () => {
        const response = await createPrivateApp().request(origin, { headers: { Authorization: authorization } });
        expect(response.status).toBe(200);
        expect(await response.text()).toContain('<html lang="zh-CN"');
        expect(response.headers.get('cache-control')).toBe('no-store');
        expect(response.headers.get('referrer-policy')).toBe('no-referrer');
    });

    it('rejects incorrect credentials', async () => {
        const response = await createPrivateApp().request(origin, { headers: { Authorization: `Basic ${btoa('admin:wrong')}` } });
        expect(response.status).toBe(401);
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

    it('serves a random short link without admin auth, redirects, or query overrides', async () => {
        const app = createPrivateApp();
        const saved = await save(app);
        expect(saved.status).toBe(200);
        const code = await saved.text();
        expect(code).toMatch(/^[a-f0-9]{32}$/);
        const response = await app.request(`${origin}/c/${code}?config=ignored&lang=en-US`);
        expect(response.status).toBe(200);
        expect(response.headers.get('location')).toBeNull();
        expect(response.headers.get('cache-control')).toBe('no-store');
        const config = yaml.load(await response.text());
        expect(config.proxies).toHaveLength(1);
        expect(config.proxies[0].name).toBe('Test');
        expect(config['proxy-groups'].some(group => group.name === '⚡ 自动选择')).toBe(true);
        const base64 = await app.request(`${origin}/x/${code}`);
        expect(base64.status).toBe(200);
        expect(atob(await base64.text())).toContain('hy2://');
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
});
