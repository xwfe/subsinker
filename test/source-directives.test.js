import { describe, it, expect, vi, afterEach } from 'vitest';
import yaml from 'js-yaml';
import { createApp } from '../src/app/createApp.jsx';
import { formLogicFn } from '../src/components/formLogic.js';
import {
    extractSourceDirectivesByLine,
    upsertSourceDirectivesInText,
    applyPerSourceTransforms
} from '../src/parsers/sourceDirectives.js';

const buildUrl = (scheme, host, path) => `${scheme}://${host}${path}`;
const appUrl = (path) => buildUrl('https', 'c.xdw.cc.cd', path);

function decodeFetchInput(input, init) {
    const url = typeof input === 'string' ? input : input.url;
    const headers = new Headers(init?.headers || (typeof input !== 'string' ? input.headers : undefined) || {});
    const redirect = init?.redirect || (typeof input !== 'string' ? input.redirect : undefined);
    return {
        url,
        ua: headers.get('User-Agent') || '',
        headers,
        redirect
    };
}

const SAMPLE_CLASH_SUB_A = `proxies:
  - name: "🇯🇵 大阪 IEPL 01"
    type: trojan
    server: jp1.tohno-node.net
    port: 443
    password: secret-password-a
    sni: jp1.tohno-node.net
  - name: "🇯🇵 大阪 倍率x5 测试"
    type: trojan
    server: jp2.tohno-node.net
    port: 443
    password: secret-password-a2
    sni: jp2.tohno-node.net
`;

const SAMPLE_CLASH_SUB_B = `proxies:
  - name: "🇭🇰 香港 BGP 01"
    type: ss
    server: hk1.beta-node.net
    port: 8388
    cipher: aes-128-gcm
    password: secret-password-b
`;

describe('Three-layer decoupled fetch architecture & per-source directives', () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('never leaks browser Mozilla/5.0 User-Agent during /api/preview across both custom and inline modes', async () => {
        const seenUas = [];
        vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
            const req = decodeFetchInput(input, init);
            seenUas.push({ modeUrl: req.url, ua: req.ua });
            if (req.ua.includes('Mozilla/5.0')) {
                return new Response('Forbidden by Cloudflare WAF', { status: 403 });
            }
            return new Response(SAMPLE_CLASH_SUB_A, { status: 200 });
        });

        const app = createApp();
        const subUrl = buildUrl('https', 'm1.tohno-0.top', '/oosaka/3a07636af2c3e5d605af0abc8b02c6d8');
        const browserUa = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36';

        for (const mode of ['custom', 'inline']) {
            const res = await app.request(appUrl('/api/preview'), {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'User-Agent': browserUa
                },
                body: JSON.stringify({
                    config: subUrl,
                    mode,
                    ua: ''
                })
            });
            expect(res.status).toBe(200);
            const data = await res.json();
            expect(data.nodeCount).toBe(2);
            expect(data.sources[0].status).toBe('ok');
            expect(data.sources[0].effectiveUa).toBe('clash.meta');
        }

        expect(seenUas.length).toBe(2);
        expect(seenUas.every((item) => item.ua === 'clash.meta')).toBe(true);
    });

    it('keeps downstream client UA version detection decoupled from upstream subscription fetch UA', async () => {
        const upstreamSeenUas = [];
        vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
            const req = decodeFetchInput(input, init);
            upstreamSeenUas.push(req.ua);
            return new Response(SAMPLE_CLASH_SUB_B, { status: 200 });
        });

        const app = createApp();
        const subUrl = buildUrl('https', 'sub-beta.tohno-0.top', '/api/v1/client/subscribe?token=abc12345');

        // Legacy non-Mihomo Clash client UA -> downstream rules should use .yaml instead of .mrs,
        // while upstream fetch still uses clash.meta
        const clashRes = await app.request(
            appUrl(`/clash?config=${encodeURIComponent(subUrl)}&expand_providers=true`),
            {
                headers: { 'User-Agent': 'ClashForWindows/0.20.39' }
            }
        );
        expect(clashRes.status).toBe(200);
        const clashDoc = yaml.load(await clashRes.text());
        const firstRuleProvider = Object.values(clashDoc['rule-providers'] || {})[0];
        expect(firstRuleProvider.format).toBe('yaml');
        expect(upstreamSeenUas[0]).toBe('clash.meta');
    });

    it('isolates per-source @ua, @prefix, @suffix, @include, and @exclude without affecting sibling sources', async () => {
        const seenByHost = new Map();
        vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
            const req = decodeFetchInput(input, init);
            const host = new URL(req.url).hostname;
            seenByHost.set(host, req.ua);

            if (host === 'm1.tohno-0.top') {
                if (req.ua !== 'ClashParty/1.7.0') {
                    return new Response('403 Forbidden', { status: 403 });
                }
                return new Response(SAMPLE_CLASH_SUB_A, { status: 200 });
            }
            if (host === 'sub-beta.tohno-0.top') {
                return new Response(SAMPLE_CLASH_SUB_B, { status: 200 });
            }
            return new Response('Not Found', { status: 404 });
        });

        const urlA = buildUrl('https', 'm1.tohno-0.top', '/oosaka/3a07636af2c3e5d605af0abc8b02c6d8');
        const urlB = buildUrl('https', 'sub-beta.tohno-0.top', '/api/v1/sub');
        const mixedConfig = [
            '# @name=大阪专线 @ua=ClashParty/1.7.0 @prefix="[专线] " @exclude="倍率|测试"',
            urlA,
            urlB
        ].join('\n');

        const app = createApp();

        // 1. Check /api/preview
        const previewRes = await app.request(appUrl('/api/preview'), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ config: mixedConfig, mode: 'custom', ua: '' })
        });
        expect(previewRes.status).toBe(200);
        const preview = await previewRes.json();
        expect(seenByHost.get('m1.tohno-0.top')).toBe('ClashParty/1.7.0');
        expect(seenByHost.get('sub-beta.tohno-0.top')).toBe('clash.meta');
        expect(preview.nodeCount).toBe(2);
        expect(preview.nodes.map((n) => n.name)).toEqual([
            '[专线] 🇯🇵 大阪 IEPL 01',
            '🇭🇰 香港 BGP 01'
        ]);
        expect(preview.sources[0].directives).toMatchObject({
            name: '大阪专线',
            ua: 'ClashParty/1.7.0',
            prefix: '[专线] ',
            exclude: '倍率|测试'
        });

        // 2. Check /clash?clash_mode=inline (pure node pool)
        const inlineRes = await app.request(
            appUrl(`/clash?clash_mode=inline&config=${encodeURIComponent(mixedConfig)}`)
        );
        expect(inlineRes.status).toBe(200);
        const inlineDoc = yaml.load(await inlineRes.text());
        expect(inlineDoc.proxies.map((p) => p.name)).toEqual([
            '[专线] 🇯🇵 大阪 IEPL 01',
            '🇭🇰 香港 BGP 01'
        ]);

        // 3. Check /singbox (custom multi-client mode)
        const singboxRes = await app.request(
            appUrl(`/singbox?config=${encodeURIComponent(mixedConfig)}`)
        );
        expect(singboxRes.status).toBe(200);
        const sbDoc = JSON.parse(await singboxRes.text());
        const outboundTags = sbDoc.outbounds.map((o) => o.tag);
        expect(outboundTags).toContain('[专线] 🇯🇵 大阪 IEPL 01');
        expect(outboundTags).toContain('🇭🇰 香港 BGP 01');
        expect(outboundTags).not.toContain('[专线] 🇯🇵 大阪 倍率x5 测试');
    });

    it('rotates client User-Agents automatically on 403 when @ua=auto-retry is enabled', async () => {
        const triedUas = [];
        vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
            const req = decodeFetchInput(input, init);
            triedUas.push(req.ua);
            if (req.ua !== 'ClashParty/1.7.0') {
                return new Response('<html><title>Just a moment...</title></html>', {
                    status: 403,
                    headers: { 'Content-Type': 'text/html' }
                });
            }
            return new Response(SAMPLE_CLASH_SUB_A, { status: 200 });
        });

        const app = createApp();
        const input = `${buildUrl('https', 'm1.tohno-0.top', '/oosaka/token')} # @ua=auto-retry`;
        const res = await app.request(appUrl('/api/preview'), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ config: input, mode: 'custom' })
        });
        expect(res.status).toBe(200);
        const body = await res.json();
        expect(body.nodeCount).toBe(2);
        expect(triedUas.length).toBeGreaterThan(1);
        expect(triedUas[triedUas.length - 1]).toBe('ClashParty/1.7.0');
    });

    it('supports safe per-source @redirect=follow while blocking redirects to private/loopback SSRF targets', async () => {
        const shortUrl = buildUrl('https', 'short.tohno-0.top', '/sub');
        const cdnUrl = buildUrl('https', 'cdn.tohno-0.top', '/real-yaml');
        const evilUrl = buildUrl('https', 'evil.tohno-0.top', '/sub');
        const loopbackTarget = buildUrl('http', '127.0.0.1:9090', '/configs');

        vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
            const req = decodeFetchInput(input, init);
            if (req.url === shortUrl) {
                return new Response(null, {
                    status: 302,
                    headers: { Location: cdnUrl }
                });
            }
            if (req.url === cdnUrl) {
                return new Response(SAMPLE_CLASH_SUB_B, { status: 200 });
            }
            if (req.url === evilUrl) {
                return new Response(null, {
                    status: 302,
                    headers: { Location: loopbackTarget }
                });
            }
            return new Response('Not Found', { status: 404 });
        });

        const app = createApp();

        // Safe HTTPS 302 succeeds ONLY when @redirect=follow is set
        const okRes = await app.request(
            appUrl(`/clash?clash_mode=inline&config=${encodeURIComponent(`${shortUrl} # @redirect=follow`)}`)
        );
        expect(okRes.status).toBe(200);
        const okDoc = yaml.load(await okRes.text());
        expect(okDoc.proxies).toHaveLength(1);

        // Redirect to 127.0.0.1 is blocked by per-hop SSRF validation
        const blockedPreview = await app.request(appUrl('/api/preview'), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                config: `${evilUrl} # @redirect=follow`,
                mode: 'inline'
            })
        });
        const blockedJson = await blockedPreview.json();
        expect(blockedJson.sources[0].status).toBe('failed');
    });

    it('emits native Mihomo proxy-providers with custom headers & filters on @passthrough=provider even if Worker gets 403', async () => {
        vi.spyOn(globalThis, 'fetch').mockImplementation(async () => {
            return new Response('error code: 1020 / Cloudflare Bot Fight', { status: 403 });
        });

        const blockedUrl = buildUrl('https', 'm1.tohno-0.top', '/oosaka/blocked');
        const manualSs = buildUrl('ss', 'YWVzLTEyOC1nY206cGFzc3dvcmQ=@hk.tohno-node.net:8388', '#🇭🇰 手工备用节点');
        const config = [
            `${blockedUrl} # @passthrough=provider @ua=ClashParty/1.7.0 @prefix="[直连] " @include="香港|大阪" @exclude="测试"`,
            manualSs
        ].join('\n');

        const app = createApp();

        // Preview marks it as `passthrough` rather than `failed`
        const previewRes = await app.request(appUrl('/api/preview'), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ config, mode: 'custom' })
        });
        const preview = await previewRes.json();
        expect(preview.sources[0].status).toBe('passthrough');
        expect(preview.sources[1].status).toBe('ok');

        // Clash custom output emits proxy-providers with header.User-Agent, filter, exclude-filter, and override
        const clashRes = await app.request(appUrl(`/clash?config=${encodeURIComponent(config)}`));
        expect(clashRes.status).toBe(200);
        const clashDoc = yaml.load(await clashRes.text());
        const providers = Object.values(clashDoc['proxy-providers'] || {});
        expect(providers).toHaveLength(1);
        expect(providers[0]).toMatchObject({
            type: 'http',
            url: blockedUrl,
            filter: '香港|大阪',
            'exclude-filter': '测试',
            header: {
                'User-Agent': ['ClashParty/1.7.0']
            },
            override: {
                'additional-prefix': '[直连] '
            }
        });
    });

    it('round-trips upsertSourceDirectivesInText and preserves intra-source dialer-proxy chains and user comments', () => {
        const sub1 = buildUrl('https', 'm1.tohno-0.top', '/oosaka/3a07636af2c3e5d605af0abc8b02c6d8');
        const manualVless = buildUrl('vless', '11111111-2222-3333-4444-555555555555@jp.tohno-node.net:443', '?security=tls#🇯🇵 手工节点 01');
        const original = [
            '# 主力机场备注 @ua=curl/7.74.0',
            `${sub1} # 原有说明`,
            manualVless
        ].join('\n');

        const updated1 = upsertSourceDirectivesInText(original, 2, {
            name: '大阪专线',
            ua: 'ClashParty/1.7.0',
            prefix: '[大阪] ',
            passthrough: 'provider'
        });
        expect(updated1).toContain('# 主力机场备注');
        expect(updated1).not.toContain('curl/7.74.0');
        expect(updated1).toContain(`${sub1} # @name=大阪专线 @ua=ClashParty/1.7.0 @prefix="[大阪] " @passthrough=provider · 原有说明`);

        // Non-HTTP URI line uses ` // ` so `#🇯🇵 手工节点 01` fragment is never corrupted
        const updated2 = upsertSourceDirectivesInText(updated1, 3, {
            prefix: '[手工] '
        });
        expect(updated2).toContain('#🇯🇵 手工节点 01 // @prefix="[手工] "');
        const parsedMap = extractSourceDirectivesByLine(updated2);
        expect(parsedMap.getForRange(2, 2)).toMatchObject({
            name: '大阪专线',
            ua: 'ClashParty/1.7.0',
            prefix: '[大阪] ',
            passthrough: 'provider'
        });
        expect(parsedMap.getForRange(3, 3)).toMatchObject({
            prefix: '[手工] '
        });

        // Intra-source dialer-proxy chain rename & survival test
        const chainResult = applyPerSourceTransforms(
            [
                { name: '前置中转', type: 'ss', server: 'relay.net', port: 443 },
                { name: '落地住宅 JP', type: 'socks5', server: 'exit.net', port: 1080, 'dialer-proxy': '前置中转' }
            ],
            { include: '落地住宅', prefix: '[链式] ' }
        );
        expect(chainResult.proxies).toHaveLength(2);
        const exitProxy = chainResult.proxies.find((p) => p.name.includes('落地住宅'));
        expect(exitProxy.name).toBe('[链式] 落地住宅 JP');
        expect(exitProxy['dialer-proxy']).toBe('[链式] 前置中转');
    });

    it('renders decoupled 3-layer UI in Form.jsx without Alpine x-cloak hazards inside x-for templates', async () => {
        const app = createApp();
        const res = await app.request(appUrl('/'));
        expect(res.status).toBe(200);
        const html = await res.text();

        // Layer 1: Per-source independent policy editor inside #node-preview-panel
        expect(html).toContain('单源独立策略');
        expect(html).toContain('仅作用于此源，不影响其他输入源');
        expect(html).toContain('applySourcePolicy(src, true)');

        // Layer 2: Mode-independent global fetch UA & node cleaning bar
        expect(html).toContain('全局拉取与节点清洗');
        expect(html).toContain('体检与所有输出模式共用');
        expect(html).toContain('id="global-fetch-ua-panel"');

        // Layer 3: Custom routing drawer explicitly scoped to output packaging only, old curl/7.74.0 placeholder removed
        expect(html).toContain('四端分流规则与底包定制');
        expect(html).not.toContain('placeholder="curl/7.74.0"');

        // Per-node click-to-view source code UI in both per-source table and global node list
        expect(html).toContain('toggleInspectNode(sNode,');
        expect(html).toContain('toggleInspectNode(node,');
        expect(html).toContain('copyActiveNodeSource()');

        // Guard against Alpine v3 template hazards: zero x-cloak inside <template x-for>
        const templateBlocks = html.split('<template x-for=').slice(1);
        expect(templateBlocks.length).toBeGreaterThan(0);
        for (const block of templateBlocks) {
            const inner = block.split('</template>')[0] || '';
            expect(inner).not.toContain('x-cloak');
        }

        // Verify formLogicFn serializes cleanly with no __name artifacts
        const serializedLogic = formLogicFn.toString();
        expect(serializedLogic).toContain('upsertLineDirectivesLocal');
        expect(serializedLogic).toContain('applySourcePolicy');
        expect(serializedLogic).toContain('toggleInspectNode');
        expect(serializedLogic).not.toContain('__name(');
    });

    it('resolves multi-format node source on POST /api/preview/node-source, enforces private auth, and avoids re-fetching sibling remote URLs', async () => {
        const fetchedHosts = [];
        vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
            const req = decodeFetchInput(input, init);
            const host = new URL(req.url).hostname;
            fetchedHosts.push(host);
            if (host === 'm1.tohno-0.top') {
                return new Response(SAMPLE_CLASH_SUB_A, { status: 200 });
            }
            if (host === 'sub-beta.tohno-0.top') {
                return new Response(SAMPLE_CLASH_SUB_B, { status: 200 });
            }
            return new Response('Not Found', { status: 404 });
        });

        const urlA = buildUrl('https', 'm1.tohno-0.top', '/oosaka/3a07636af2c3e5d605af0abc8b02c6d8');
        const urlB = buildUrl('https', 'sub-beta.tohno-0.top', '/api/v1/sub');
        const manualVless = buildUrl('vless', '11111111-2222-3333-4444-555555555555@jp.tohno-node.net:443', '?security=tls&sni=jp.tohno-node.net#🇯🇵 手工直连 01');
        const config = [
            `${urlA} # @prefix="[专线] " @exclude="测试"`,
            urlB,
            manualVless
        ].join('\n');

        // 1. Private mode enforces 401 on unauthenticated POST /api/preview/node-source
        const password = 'test-admin-secret-password';
        const privateApp = createApp({
            config: { privateMode: true, adminPassword: password }
        });
        const unauthRes = await privateApp.request(appUrl('/api/preview/node-source'), {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Origin: buildUrl('https', 'c.xdw.cc.cd', '')
            },
            body: JSON.stringify({ config, sourceIndex: 1, nodeName: '[专线] 🇯🇵 大阪 IEPL 01', nodeOrdinal: 0 })
        });
        expect(unauthRes.status).toBe(401);
        expect(fetchedHosts).toHaveLength(0);

        // 2. Authenticated call inspects Source #1 directly WITHOUT fetching Source #2 (`sub-beta.tohno-0.top`)
        const authedRes = await privateApp.request(appUrl('/api/preview/node-source'), {
            method: 'POST',
            headers: {
                Authorization: `Basic ${btoa(`admin:${password}`)}`,
                'Content-Type': 'application/json',
                Origin: buildUrl('https', 'c.xdw.cc.cd', '')
            },
            body: JSON.stringify({
                config,
                mode: 'custom',
                sourceIndex: 1,
                nodeName: '[专线] 🇯🇵 大阪 IEPL 01',
                nodeOrdinal: 0
            })
        });
        expect(authedRes.status).toBe(200);
        expect(fetchedHosts).toEqual(['m1.tohno-0.top']);

        const detail = await authedRes.json();
        expect(detail.name).toBe('[专线] 🇯🇵 大阪 IEPL 01');
        expect(detail.protocol).toBe('Trojan');
        expect(detail.sourceIndex).toBe(1);
        expect(detail.formats.raw).toContain('secret-password-a');
        expect(detail.formats.raw).toContain('jp1.tohno-node.net');
        const parsedClashList = yaml.load(detail.formats.clash);
        expect(parsedClashList[0].name).toBe('[专线] 🇯🇵 大阪 IEPL 01');
        expect(detail.formats.singbox).toContain('"type": "trojan"');
        expect(detail.formats.uri).toContain('trojan://');
        expect(detail.formats.surge).toContain('[专线] 🇯🇵 大阪 IEPL 01 = trojan, jp1.tohno-node.net, 443');

        // 3. Inspecting local manual VLESS URI (Source #3) triggers zero network fetches
        fetchedHosts.length = 0;
        const localRes = await privateApp.request(appUrl('/api/preview/node-source'), {
            method: 'POST',
            headers: {
                Authorization: `Basic ${btoa(`admin:${password}`)}`,
                'Content-Type': 'application/json',
                Origin: buildUrl('https', 'c.xdw.cc.cd', '')
            },
            body: JSON.stringify({
                config,
                mode: 'custom',
                sourceIndex: 3,
                nodeName: '🇯🇵 手工直连 01',
                nodeOrdinal: 0
            })
        });
        expect(localRes.status).toBe(200);
        expect(fetchedHosts).toHaveLength(0);
        const localDetail = await localRes.json();
        expect(localDetail.startLine).toBe(3);
        expect(localDetail.formats.raw).toBe(manualVless);
        expect(localDetail.formats.clash).toContain('type: vless');
        expect(localDetail.formats.singbox).toContain('"uuid": "11111111-2222-3333-4444-555555555555"');
        // VLESS is unsupported in Surge -> surge format omitted cleanly rather than returning `# ... Unsupported`
        expect(localDetail.formats.surge).toBe('');
    });
});
