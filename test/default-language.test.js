import { describe, expect, it } from 'vitest';
import yaml from 'js-yaml';
import { createApp } from '../src/app/createApp.jsx';

describe('Default language', () => {
    it.each([undefined, 'en-US,en;q=0.9', 'ru-RU', 'ja-JP'])('defaults to Chinese for Accept-Language=%s', async (language) => {
        const app = createApp();
        const response = await app.request('https://example.com/', {
            headers: language ? { 'Accept-Language': language } : {}
        });
        expect(response.status).toBe(200);
        const html = await response.text();
        expect(html).toContain('<html lang="zh-CN"');
        expect(html).toContain('输入源');
        expect(html).toContain('切换明暗主题');
        expect(html).toContain("document.documentElement.lang || 'zh-CN'");
        expect(html).not.toContain('navigator.language');
    });

    it('honors an explicit language', async () => {
        const response = await createApp().request('https://example.com/?lang=en-US');
        const html = await response.text();
        expect(html).toContain('<html lang="en-US"');
        expect(html).toContain('Input Source');
    });

    it('normalizes unsupported language values', async () => {
        const response = await createApp().request('https://example.com/?lang=unsupported');
        expect(await response.text()).toContain('<html lang="zh-CN"');
    });

    it('uses Chinese group names regardless of the client language', async () => {
        const url = new URL('https://example.com/clash');
        url.searchParams.set('config', 'hy2://test-only@node.example.com:443#Test');
        const response = await createApp().request(url.toString(), {
            headers: { 'Accept-Language': 'en-US' }
        });
        expect(response.status).toBe(200);
        const config = yaml.load(await response.text());
        expect(config['proxy-groups'].some(group => group.name === '⚡ 自动选择')).toBe(true);
    });
});
