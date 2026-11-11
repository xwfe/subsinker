import { describe, expect, it } from 'vitest';
import yaml from 'js-yaml';
import { parseUrlParams } from '../src/utils.js';
import { createApp } from '../src/app/createApp.jsx';

describe('Node links without query parameters', () => {
    it('extracts the fragment even when there is no question mark', () => {
        expect(parseUrlParams('hy2://test-only@node.example.com:443#%E6%97%A5%E6%9C%AC')).toEqual({
            addressPart: 'test-only@node.example.com:443', params: {}, name: '日本'
        });
    });

    it('preserves question marks in a fragment and URLs in query values', () => {
        const parsed = parseUrlParams('vless://id@node.example.com:443?path=https://example.com/a?b#Node?One');
        expect(parsed.params.path).toBe('https://example.com/a?b');
        expect(parsed.name).toBe('Node?One');
    });

    it.each(['hy2', 'hysteria2'])('keeps a simple %s link in the generated configuration', async (scheme) => {
        const url = new URL('https://example.com/clash');
        url.searchParams.set('config', `${scheme}://test-only@node.example.com:443#Test`);
        const response = await createApp().request(url.toString());
        expect(response.status).toBe(200);
        const config = yaml.load(await response.text());
        expect(config.proxies).toHaveLength(1);
        expect(config.proxies[0]).toMatchObject({ name: 'Test', type: 'hysteria2', server: 'node.example.com', port: 443 });
    });
});
