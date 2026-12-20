import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import yaml from 'js-yaml';
import { createApp } from '../src/app/createApp.jsx';
import { resetAuthSecurityStateForTest } from '../src/app/privateAccess.js';
import { MemoryKVAdapter } from '../src/adapters/kv/memoryKv.js';
import { PASSKEY_STORAGE_KEY, bytesToBase64Url } from '../src/services/passkeyAuthService.js';
import { formLogicFn } from '../src/components/formLogic.js';

const SEP = [':', '/', '/'].join('');
const u = (scheme, rest) => `${scheme}${SEP}${rest}`;
const HOST_BASE = ['example', 'com'].join('.');
const ORIGIN = u('https', `sub.${HOST_BASE}`);
const enc = new TextEncoder();

function p1363ToDerSignature(p1363Bytes) {
    const u8 = new Uint8Array(p1363Bytes);
    const encodeInt = (rawSlice) => {
        let idx = 0;
        while (idx < rawSlice.length - 1 && rawSlice[idx] === 0) idx++;
        const trimmed = rawSlice.subarray(idx);
        const needsPad = (trimmed[0] & 0x80) !== 0;
        const out = new Uint8Array(2 + trimmed.length + (needsPad ? 1 : 0));
        out[0] = 0x02;
        out[1] = trimmed.length + (needsPad ? 1 : 0);
        if (needsPad) {
            out[2] = 0x00;
            out.set(trimmed, 3);
        } else {
            out.set(trimmed, 2);
        }
        return out;
    };
    const rDer = encodeInt(u8.subarray(0, 32));
    const sDer = encodeInt(u8.subarray(32, 64));
    const seq = new Uint8Array(2 + rDer.length + sDer.length);
    seq[0] = 0x30;
    seq[1] = rDer.length + sDer.length;
    seq.set(rDer, 2);
    seq.set(sDer, 2 + rDer.length);
    return seq;
}

async function buildAuthenticatorData(rpId, flags = 0x05, signCount = 1) {
    const rpHash = new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(rpId)));
    const authData = new Uint8Array(37);
    authData.set(rpHash, 0);
    authData[32] = flags;
    authData[33] = (signCount >>> 24) & 0xff;
    authData[34] = (signCount >>> 16) & 0xff;
    authData[35] = (signCount >>> 8) & 0xff;
    authData[36] = signCount & 0xff;
    return authData;
}

function buildMinimalCborAttestationEd25519(rpHash32, credIdBytes, pubX32) {
    const cborBstrHeader = (len) => {
        if (len < 24) return [0x40 | len];
        if (len < 256) return [0x58, len];
        return [0x59, (len >> 8) & 0xff, len & 0xff];
    };
    const coseKey = new Uint8Array([
        0xa4,
        0x01, 0x01,
        0x03, 0x27,
        0x20, 0x06,
        0x21, 0x58, 0x20, ...pubX32
    ]);
    const authData = new Uint8Array(37 + 16 + 2 + credIdBytes.length + coseKey.length);
    authData.set(rpHash32, 0);
    authData[32] = 0x45; // UP | UV | AT
    authData[53] = (credIdBytes.length >> 8) & 0xff;
    authData[54] = credIdBytes.length & 0xff;
    authData.set(credIdBytes, 55);
    authData.set(coseKey, 55 + credIdBytes.length);

    const keyAuthData = [0x68, ...enc.encode('authData')];
    const bstrHdr = cborBstrHeader(authData.length);
    return new Uint8Array([0xa1, ...keyAuthData, ...bstrHdr, ...authData]);
}

afterEach(() => {
    resetAuthSecurityStateForTest();
    vi.unstubAllGlobals();
});

describe('Item 2: Single-depth (depth=1), same-origin-isolated nested proxy-providers expansion', () => {
    it('auto-expands same-origin nested HTTP & inline proxy-providers, honors proxy-groups.use order & overrides, and blocks depth > 1 recursion', async () => {
        const parentUrl = u('https', `a.${HOST_BASE}/sub/clash.yaml`);
        const hkProviderUrl = u('https', `a.${HOST_BASE}/providers/hk.yaml`);
        const jpProviderUrl = u('https', `a.${HOST_BASE}/providers/jp.b64`);
        const depth2Url = u('https', `a.${HOST_BASE}/providers/depth2-never.yaml`);

        const seenHeadersByUrl = new Map();
        const fetchMock = vi.fn(async (reqOrUrl, init = {}) => {
            const targetUrl = typeof reqOrUrl === 'string' ? reqOrUrl : reqOrUrl.url;
            const reqHeaders = typeof reqOrUrl === 'object' && reqOrUrl.headers
                ? Object.fromEntries(reqOrUrl.headers.entries())
                : (init.headers instanceof Headers ? Object.fromEntries(init.headers.entries()) : (init.headers || {}));
            seenHeadersByUrl.set(targetUrl, reqHeaders);

            if (targetUrl === parentUrl) {
                return new Response(yaml.dump({
                    'proxy-providers': {
                        jp_pool: {
                            type: 'http',
                            url: jpProviderUrl,
                            override: { 'additional-prefix': '[JP池] ' }
                        },
                        hk_pool: {
                            type: 'http',
                            url: hkProviderUrl,
                            filter: '(?i)香港|HK',
                            'exclude-filter': '试用',
                            override: { 'additional-suffix': ' · 专线' }
                        },
                        inline_pool: {
                            type: 'inline',
                            payload: [
                                { name: '🇸🇬 新加坡直出', type: 'ss', server: '198.51.100.19', port: 8388, cipher: 'aes-128-gcm', password: 'pw' }
                            ]
                        }
                    },
                    'proxy-groups': [
                        { name: '🚀 节点选择', type: 'select', use: ['hk_pool', 'jp_pool'] }
                    ],
                    rules: ['MATCH,🚀 节点选择']
                }), {
                    status: 200,
                    headers: { 'subscription-userinfo': 'upload=1024; download=2048; total=1048576; expire=1999999999' }
                });
            }

            if (targetUrl === hkProviderUrl) {
                return new Response(yaml.dump({
                    'proxy-providers': {
                        evil_depth2: { type: 'http', url: depth2Url }
                    },
                    proxies: [
                        { name: '香港 BGP 01', type: 'trojan', server: '198.51.100.11', port: 443, password: 'tk1', sni: 'hk-edge' },
                        { name: '香港 试用 02', type: 'trojan', server: '198.51.100.12', port: 443, password: 'tk2', sni: 'hk-edge' },
                        { name: '美国 01', type: 'trojan', server: '198.51.100.13', port: 443, password: 'tk3', sni: 'us-edge' }
                    ]
                }), { status: 200 });
            }

            if (targetUrl === jpProviderUrl) {
                const rawLines = [
                    u('hy2', 'hy-pass@198.51.100.21:8443?sni=jp-node#日本东京 01'),
                    depth2Url
                ].join('\n');
                return new Response(btoa(unescape(encodeURIComponent(rawLines))), { status: 200 });
            }

            return new Response('should never fetch depth 2', { status: 500 });
        });
        vi.stubGlobal('fetch', fetchMock);

        const app = createApp();
        const inputWithHeaders = `${parentUrl} # @headers="X-Airport-Auth: secret-same-origin-token"`;

        const inlineRes = await app.request(`${ORIGIN}/clash?${new URLSearchParams({ config: inputWithHeaders, clash_mode: 'inline' })}`);
        expect(inlineRes.status).toBe(200);
        const inlineDoc = yaml.load(await inlineRes.text());
        expect(inlineDoc.proxies.map(p => p.name)).toEqual([
            '🇸🇬 新加坡直出',
            '香港 BGP 01 · 专线',
            '[JP池] 日本东京 01'
        ]);
        expect(seenHeadersByUrl.get(hkProviderUrl)?.['x-airport-auth'] || seenHeadersByUrl.get(hkProviderUrl)?.['X-Airport-Auth']).toBe('secret-same-origin-token');
        expect(seenHeadersByUrl.has(depth2Url)).toBe(false);

        const customClashRes = await app.request(`${ORIGIN}/clash?${new URLSearchParams({ config: parentUrl })}`);
        expect(customClashRes.status).toBe(200);
        const customClashDoc = yaml.load(await customClashRes.text());
        expect(customClashDoc.proxies.map(p => p.name)).toContain('香港 BGP 01 · 专线');
        expect(customClashDoc.proxies.map(p => p.name)).toContain('[JP池] 日本东京 01');

        const sbRes = await app.request(`${ORIGIN}/singbox?${new URLSearchParams({ config: parentUrl })}`);
        expect(sbRes.status).toBe(200);
        const sbDoc = await sbRes.json();
        const sbTags = sbDoc.outbounds.map(o => o.tag);
        expect(sbTags).toContain('香港 BGP 01 · 专线');
        expect(sbTags).toContain('[JP池] 日本东京 01');
    });

    it('isolates custom @headers across different hostnames when @expand-providers is authorized and rejects unsafe SSRF provider URLs', async () => {
        const parentUrl = u('https', `a.${HOST_BASE}/sub.yaml`);
        const cdnProviderUrl = u('https', `b.${HOST_BASE}/pool.yaml`);
        const unsafeLanUrl = u('http', '192.168.1.1/admin');

        const capturedHeaders = new Map();
        const fetchMock = vi.fn(async (reqOrUrl, init = {}) => {
            const targetUrl = typeof reqOrUrl === 'string' ? reqOrUrl : reqOrUrl.url;
            const hdrs = typeof reqOrUrl === 'object' && reqOrUrl.headers
                ? Object.fromEntries(reqOrUrl.headers.entries())
                : (init.headers instanceof Headers ? Object.fromEntries(init.headers.entries()) : (init.headers || {}));
            capturedHeaders.set(targetUrl, hdrs);

            if (targetUrl === parentUrl) {
                return new Response(yaml.dump({
                    'proxy-providers': {
                        lan_ssrf: { type: 'http', url: unsafeLanUrl },
                        cdn_pool: {
                            type: 'http',
                            url: cdnProviderUrl,
                            header: { 'User-Agent': ['MihomoCustom/1.19'] }
                        }
                    }
                }), { status: 200 });
            }
            if (targetUrl === cdnProviderUrl) {
                return new Response(yaml.dump({
                    payload: [
                        { name: '🇺🇸 洛杉矶 CDN', type: 'ss', server: '198.51.100.88', port: 443, cipher: 'aes-256-gcm', password: 'pw' }
                    ]
                }), { status: 200 });
            }
            return new Response('unexpected', { status: 404 });
        });
        vi.stubGlobal('fetch', fetchMock);

        const app = createApp();

        const blockedPreviewRes = await app.request(`${ORIGIN}/api/preview`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ config: `${parentUrl} # @headers="Authorization: Bearer secret-parent-jwt"` })
        });
        expect(blockedPreviewRes.status).toBe(200);
        const blockedPreview = await blockedPreviewRes.json();
        expect(blockedPreview.nodeCount).toBe(0);
        expect(blockedPreview.sources[0].reason).toContain('@expand-providers');
        expect(capturedHeaders.has(cdnProviderUrl)).toBe(false);
        expect(capturedHeaders.has(unsafeLanUrl)).toBe(false);

        const allowedInput = `${parentUrl} # @expand-providers @headers="Authorization: Bearer secret-parent-jwt"`;
        const previewRes = await app.request(`${ORIGIN}/api/preview`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ config: allowedInput, includeNodePayloads: true })
        });
        expect(previewRes.status).toBe(200);
        const preview = await previewRes.json();
        expect(preview.nodeCount).toBe(1);
        expect(preview.nodes[0].name).toBe('🇺🇸 洛杉矶 CDN');
        expect(capturedHeaders.has(unsafeLanUrl)).toBe(false);

        const parentSentAuth = capturedHeaders.get(parentUrl)?.authorization || capturedHeaders.get(parentUrl)?.Authorization;
        const cdnSentAuth = capturedHeaders.get(cdnProviderUrl)?.authorization || capturedHeaders.get(cdnProviderUrl)?.Authorization;
        const cdnSentUa = capturedHeaders.get(cdnProviderUrl)?.['user-agent'] || capturedHeaders.get(cdnProviderUrl)?.['User-Agent'];
        expect(parentSentAuth).toBe('Bearer secret-parent-jwt');
        expect(cdnSentAuth).toBeUndefined();
        expect(cdnSentUa).toBe('MihomoCustom/1.19');
    });
});

describe('Item 5 & Item 7: WebCrypto WebAuthn Passkey (0-KV-put login) + Scoped API_TOKEN & SKILL.md', () => {
    it('completes ES256 & Ed25519 Passkey registration and passwordless login with ZERO kv.put writes on login', async () => {
        const kv = new MemoryKVAdapter();
        const adminPassword = 'test-admin-strong-password';
        const basicAuth = `Basic ${btoa(`admin:${adminPassword}`)}`;
        const rpDomain = `sub.${HOST_BASE}`;
        const app = createApp({
            kv,
            config: {
                privateMode: true,
                adminUsername: 'admin',
                adminPassword
            }
        });

        const es256Pair = await crypto.subtle.generateKey(
            { name: 'ECDSA', namedCurve: 'P-256' },
            true,
            ['sign', 'verify']
        );
        const spkiBuf = await crypto.subtle.exportKey('spki', es256Pair.publicKey);
        const credId = bytesToBase64Url(crypto.getRandomValues(new Uint8Array(24)));

        const regOptRes = await app.request(`${ORIGIN}/auth/passkey/register-options`, {
            method: 'POST',
            headers: {
                Authorization: basicAuth,
                Origin: ORIGIN,
                'Content-Type': 'application/json'
            },
            body: '{}'
        });
        expect(regOptRes.status).toBe(200);
        const regOpt = await regOptRes.json();
        expect(regOpt.ok).toBe(true);
        expect(regOpt.options.rp.id).toBe(rpDomain);

        const regAuthData = await buildAuthenticatorData(rpDomain, 0x05, 1);
        const regClientData = enc.encode(JSON.stringify({
            type: 'webauthn.create',
            challenge: regOpt.options.challenge,
            origin: ORIGIN
        }));

        const regSaveRes = await app.request(`${ORIGIN}/auth/passkey/register`, {
            method: 'POST',
            headers: {
                Authorization: basicAuth,
                Origin: ORIGIN,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                challengeToken: regOpt.challengeToken,
                credential: {
                    id: credId,
                    name: 'MacBook Pro Touch ID',
                    type: 'public-key',
                    response: {
                        clientDataJSON: bytesToBase64Url(regClientData),
                        authenticatorData: bytesToBase64Url(regAuthData),
                        publicKey: bytesToBase64Url(new Uint8Array(spkiBuf)),
                        publicKeyAlgorithm: -7,
                        transports: ['internal']
                    }
                }
            })
        });
        expect(regSaveRes.status).toBe(200);
        expect(await kv.get(PASSKEY_STORAGE_KEY)).toBeTruthy();

        const edPair = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
        const edJwk = await crypto.subtle.exportKey('jwk', edPair.publicKey);
        const edPubX = Uint8Array.from(atob(edJwk.x.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (edJwk.x.length % 4)) % 4)), c => c.charCodeAt(0));
        const edCredBytes = crypto.getRandomValues(new Uint8Array(20));
        const edCredId = bytesToBase64Url(edCredBytes);
        const rpHash = new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(rpDomain)));
        const attObj = buildMinimalCborAttestationEd25519(rpHash, edCredBytes, edPubX);

        const regOpt2 = await (await app.request(`${ORIGIN}/auth/passkey/register-options`, {
            method: 'POST',
            headers: { Authorization: basicAuth, Origin: ORIGIN, 'Content-Type': 'application/json' },
            body: '{}'
        })).json();
        const reg2Res = await app.request(`${ORIGIN}/auth/passkey/register`, {
            method: 'POST',
            headers: { Authorization: basicAuth, Origin: ORIGIN, 'Content-Type': 'application/json' },
            body: JSON.stringify({
                challengeToken: regOpt2.challengeToken,
                credential: {
                    id: edCredId,
                    name: 'iPhone Face ID (Ed25519)',
                    type: 'public-key',
                    response: {
                        clientDataJSON: bytesToBase64Url(enc.encode(JSON.stringify({
                            type: 'webauthn.create',
                            challenge: regOpt2.options.challenge,
                            origin: ORIGIN
                        }))),
                        attestationObject: bytesToBase64Url(attObj)
                    }
                }
            })
        });
        expect(reg2Res.status).toBe(200);

        const chalData = await (await app.request(`${ORIGIN}/auth/challenge`)).json();
        expect(chalData.passkeySupported).toBe(true);
        expect(chalData.hasPasskeys).toBe(true);

        const putSpy = vi.spyOn(kv, 'put');
        const loginOptRes = await app.request(`${ORIGIN}/auth/passkey/login-options`, {
            method: 'POST',
            headers: { Origin: ORIGIN, 'Content-Type': 'application/json' },
            body: '{}'
        });
        expect(loginOptRes.status).toBe(200);
        const loginOpt = await loginOptRes.json();
        expect(loginOpt.options.allowCredentials).toHaveLength(2);

        const loginAuthData = await buildAuthenticatorData(rpDomain, 0x05, 2);
        const loginClientData = enc.encode(JSON.stringify({
            type: 'webauthn.get',
            challenge: loginOpt.options.challenge,
            origin: ORIGIN
        }));
        const clientDataHash = new Uint8Array(await crypto.subtle.digest('SHA-256', loginClientData));
        const signedPayload = new Uint8Array(loginAuthData.length + clientDataHash.length);
        signedPayload.set(loginAuthData, 0);
        signedPayload.set(clientDataHash, loginAuthData.length);

        const p1363Sig = await crypto.subtle.sign(
            { name: 'ECDSA', hash: 'SHA-256' },
            es256Pair.privateKey,
            signedPayload
        );
        const derSig = p1363ToDerSignature(p1363Sig);

        const loginRes = await app.request(`${ORIGIN}/auth/passkey/login`, {
            method: 'POST',
            headers: { Origin: ORIGIN, 'Content-Type': 'application/json' },
            body: JSON.stringify({
                challengeToken: loginOpt.challengeToken,
                remember: true,
                credential: {
                    id: credId,
                    type: 'public-key',
                    response: {
                        clientDataJSON: bytesToBase64Url(loginClientData),
                        authenticatorData: bytesToBase64Url(loginAuthData),
                        signature: bytesToBase64Url(derSig)
                    }
                }
            })
        });
        expect(loginRes.status).toBe(200);
        expect(putSpy).not.toHaveBeenCalled();
        const setCookie = loginRes.headers.get('set-cookie') || '';
        expect(setCookie).toContain('subsinker_session=');
        expect(setCookie).toContain('HttpOnly');

        const replayRes = await app.request(`${ORIGIN}/auth/passkey/login`, {
            method: 'POST',
            headers: { Origin: ORIGIN, 'Content-Type': 'application/json' },
            body: JSON.stringify({
                challengeToken: loginOpt.challengeToken,
                credential: {
                    id: credId,
                    response: {
                        clientDataJSON: bytesToBase64Url(loginClientData),
                        authenticatorData: bytesToBase64Url(loginAuthData),
                        signature: bytesToBase64Url(derSig)
                    }
                }
            })
        });
        expect(replayRes.status).toBe(400);

        const sessionCookie = setCookie.split(';')[0];
        const listRes = await app.request(`${ORIGIN}/auth/passkey/credentials`, {
            headers: { Cookie: sessionCookie }
        });
        expect(listRes.status).toBe(200);
        const listed = await listRes.json();
        expect(listed.items).toHaveLength(2);

        const delRes = await app.request(`${ORIGIN}/auth/passkey/credentials/${encodeURIComponent(edCredId)}`, {
            method: 'DELETE',
            headers: { Cookie: sessionCookie, Origin: ORIGIN }
        });
        expect(delRes.status).toBe(200);
        expect((await delRes.json()).remaining).toBe(1);
    });

    it('supports scoped API_TOKEN (Bearer & X-API-Key) for CLI/Agents while blocking /auth/* and admin HTML views', async () => {
        const kv = new MemoryKVAdapter();
        const apiToken = 'xk_agent_scoped_token_1234567890abcdef';
        const app = createApp({
            kv,
            config: {
                privateMode: true,
                adminPassword: 'admin-password-only',
                apiToken
            }
        });

        const sampleNode = u('hy2', 'agent-pw@198.51.100.77:8443?sni=hk-node#香港 Agent 01');

        const previewRes = await app.request(`${ORIGIN}/api/preview`, {
            method: 'POST',
            headers: {
                Authorization: `Bearer ${apiToken}`,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                config: sampleNode,
                rename: '$Flag $Country$DupIndex · $Protocol'
            })
        });
        expect(previewRes.status).toBe(200);
        const preview = await previewRes.json();
        expect(preview.nodeCount).toBe(1);
        expect(preview.nodes[0].name).toBe('🇭🇰 香港 · Hysteria2');

        const clashUrl = `${ORIGIN}/clash?${new URLSearchParams({ config: sampleNode, clash_mode: 'inline' })}`;
        const shortenRes = await app.request(`${ORIGIN}/shorten-v2`, {
            method: 'POST',
            headers: {
                'X-API-Key': apiToken,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({ url: clashUrl })
        });
        expect(shortenRes.status).toBe(200);
        const shortCode = (await shortenRes.text()).trim();
        expect(shortCode.length).toBeGreaterThanOrEqual(24);

        const forbiddenPasskey = await app.request(`${ORIGIN}/auth/passkey/credentials`, {
            headers: { Authorization: `Bearer ${apiToken}` }
        });
        expect(forbiddenPasskey.status).toBe(403);

        const forbiddenHtml = await app.request(`${ORIGIN}/`, {
            headers: { Authorization: `Bearer ${apiToken}` }
        });
        expect(forbiddenHtml.status).toBe(403);

        const skillPath = path.resolve(process.cwd(), 'skills/subsinker/SKILL.md');
        expect(fs.existsSync(skillPath)).toBe(true);
        const skillContent = fs.readFileSync(skillPath, 'utf8');
        expect(skillContent).toContain('name: subsinker');
        expect(skillContent).toContain('SUBSINKER_API_TOKEN');
        expect(skillContent).toContain('/api/preview');
        expect(skillContent).toContain('/shorten-v2');
    });
});

describe('Item 6: Read-only Diff comparison preview before overwriting drafts', () => {
    let origWindow;
    let origLocalStorage;
    let origFetch;
    let origDocument;
    let origCustomEvent;

    beforeEach(() => {
        origWindow = globalThis.window;
        origLocalStorage = globalThis.localStorage;
        origFetch = globalThis.fetch;
        origDocument = globalThis.document;
        origCustomEvent = globalThis.CustomEvent;

        const store = new Map();
        globalThis.localStorage = {
            getItem: (k) => (store.has(k) ? store.get(k) : null),
            setItem: (k, v) => { store.set(k, String(v)); },
            removeItem: (k) => { store.delete(k); },
            clear: () => { store.clear(); }
        };
        globalThis.CustomEvent = class FakeCustomEvent {
            constructor(type, init = {}) { this.type = type; this.detail = init.detail; }
        };
        globalThis.window = {
            location: { origin: ORIGIN, href: `${ORIGIN}/`, pathname: '/', search: '' },
            history: { replaceState: vi.fn(), pushState: vi.fn() },
            APP_TRANSLATIONS: {
                saveConfigSuccess: '保存成功',
                configContentRequired: '请输入配置'
            },
            PREDEFINED_RULE_SETS: { minimal: ['Ad Block'], balanced: ['Ad Block', 'Google'] },
            DEFAULT_BASE_CONFIGS: {
                singbox: '{\n  "log": {\n    "level": "info"\n  }\n}',
                clash: 'mixed-port: 7890\nmode: rule'
            },
            APP_LANG: 'zh-CN',
            dispatchEvent: vi.fn()
        };
        globalThis.document = {
            querySelector: () => null,
            getElementById: () => null
        };
    });

    afterEach(() => {
        globalThis.window = origWindow;
        globalThis.localStorage = origLocalStorage;
        globalThis.fetch = origFetch;
        globalThis.document = origDocument;
        globalThis.CustomEvent = origCustomEvent;
    });

    it('intercepts snapshot restore & base config overwrite with read-only line/policy diff modal before applying', async () => {
        const savedConfigs = [];
        globalThis.fetch = vi.fn(async (url, init = {}) => {
            if (String(url) === '/api/snapshots') {
                return new Response(JSON.stringify({ synced: true, items: [] }), { status: 200 });
            }
            if (String(url) === '/config' && init.method === 'POST') {
                savedConfigs.push(JSON.parse(init.body));
                return new Response(`singbox_cfg_${savedConfigs.length}`, { status: 200 });
            }
            return new Response('Not Found', { status: 404 });
        });

        formLogicFn();
        const vm = window.formData();
        vm.$watch = () => {};
        vm.init();

        vm.configType = 'singbox';
        vm.configEditor = '{\n  "log": {\n    "level": "warn"\n  }\n}';
        expect(vm.openBaseConfigDiffPreview()).toBe(true);
        expect(vm.diffModalOpen).toBe(true);
        expect(vm.diffBaseConfigSection.hasChanges).toBe(true);
        expect(vm.diffBaseConfigSection.addedCount).toBe(1);
        expect(vm.diffBaseConfigSection.removedCount).toBe(1);
        vm.closeDiffModal();

        await vm.requestSaveBaseConfig();
        expect(savedConfigs).toHaveLength(1);
        expect(vm.currentConfigId).toBe('singbox_cfg_1');

        vm.configEditor = '{\n  "log": {\n    "level": "error"\n  }\n}';
        await vm.requestSaveBaseConfig();
        expect(vm.diffModalOpen).toBe(true);
        expect(vm.diffModalKind).toBe('baseConfig');
        expect(savedConfigs).toHaveLength(1);

        await vm.confirmDiffApply();
        expect(savedConfigs).toHaveLength(2);
        expect(vm.currentConfigId).toBe('singbox_cfg_2');

        vm.input = u('hy2', 'old@198.51.100.10:443#香港历史节点');
        vm.groupByCountry = true;
        await vm.recordLocalPreviewSnapshot({ nodeCount: 1, sources: [{ index: 1 }] });
        expect(vm.localSnapshots).toHaveLength(1);
        const targetSnap = vm.localSnapshots[0];

        vm.input = u('hy2', 'unsaved-draft@198.51.100.99:443#东京未保存草稿');
        vm.groupByCountry = false;

        await vm.requestRestoreSnapshot(targetSnap);
        expect(vm.diffModalOpen).toBe(true);
        expect(vm.diffModalKind).toBe('snapshot');
        expect(vm.diffInputSection.hasChanges).toBe(true);
        expect(vm.diffPolicyChanges.some(c => c.label === '按地区自动分组')).toBe(true);
        expect(vm.input).toContain('东京未保存草稿');

        await vm.confirmDiffApply();
        expect(vm.input).toContain('香港历史节点');
        expect(vm.groupByCountry).toBe(true);
        expect(vm.preSnapshotDraft.input).toContain('东京未保存草稿');
    });
});
