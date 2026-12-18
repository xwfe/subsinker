import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
    compressSnapshotPayload,
    decompressSnapshotPayload,
    computePayloadFingerprint
} from '../src/utils/snapshotCompression.js';
import { SnapshotHistoryService } from '../src/services/snapshotHistoryService.js';
import { MemoryKVAdapter } from '../src/adapters/kv/memoryKv.js';
import { createApp } from '../src/app/createApp.jsx';
import { formLogicFn } from '../src/components/formLogic.js';

const LOCAL_ORIGIN = ['http:', '//localhost'].join('');
const WEB_ORIGIN = ['https:', '//sub.test'].join('');
const VLESS_PREFIX = ['vless:', '//'].join('');
const HTTPS_PREFIX = ['https:', '//'].join('');

function createMemoryStorage() {
    const store = new Map();
    return {
        getItem: (k) => (store.has(k) ? store.get(k) : null),
        setItem: (k, v) => { store.set(k, String(v)); },
        removeItem: (k) => { store.delete(k); },
        clear: () => { store.clear(); }
    };
}

describe('snapshotCompression', () => {
    it('compresses repetitive payloads with gzip and round-trips losslessly', async () => {
        const nodes = Array.from({ length: 40 }, (_, i) =>
            `${VLESS_PREFIX}11111111-1111-4111-8111-111111111111@node-${i}.test:443?encryption=none&security=reality&pbk=demoKey123456&sid=01&fp=chrome#HK-Node-${i}`
        ).join('\n');
        const payload = {
            input: nodes,
            config: {
                clashMode: 'standard',
                dedupeNodes: true,
                filterInfoNodes: true,
                excludeNodes: '维护|过期\nexact:测试节点',
                selectedRules: ['AI Services', 'Google', 'GitHub'],
                selectedPredefinedRule: 'custom',
                customRules: [{ name: 'MyApp', domain_suffix: 'app.test' }]
            }
        };

        const compressed = await compressSnapshotPayload(payload);
        expect(compressed.encoding).toBe('gzip');
        expect(compressed.encoded.startsWith('gz1:')).toBe(true);
        expect(compressed.storedBytes).toBeLessThan(compressed.rawBytes);
        expect(compressed.savedRatio).toBeGreaterThan(0.3);

        const restored = await decompressSnapshotPayload(compressed.encoded);
        expect(restored).toEqual(payload);
    });

    it('falls back to raw1 when gzip is not smaller and round-trips identically', async () => {
        const tiny = { input: 'a', config: {} };
        const compressed = await compressSnapshotPayload(tiny);
        expect(compressed.encoding).toBe('raw');
        expect(compressed.encoded.startsWith('raw1:')).toBe(true);

        const restored = await decompressSnapshotPayload(compressed.encoded);
        expect(restored).toEqual(tiny);
    });

    it('computes deterministic SHA-256 fingerprints', async () => {
        const a = await computePayloadFingerprint(`{"input":"${VLESS_PREFIX}a","config":{}}`);
        const b = await computePayloadFingerprint(`{"input":"${VLESS_PREFIX}a","config":{}}`);
        const c = await computePayloadFingerprint(`{"input":"${VLESS_PREFIX}b","config":{}}`);
        expect(a).toBe(b);
        expect(a).not.toBe(c);
        expect(a).toMatch(/^[0-9a-f]{16}$/);
    });
});

describe('SnapshotHistoryService', () => {
    it('enforces finalized conversion snapshots and rejects previews or missing links', async () => {
        const kv = new MemoryKVAdapter();
        const service = new SnapshotHistoryService(kv);

        await expect(service.saveConversionSnapshot({
            kind: 'preview',
            input: `${VLESS_PREFIX}11111111-1111-4111-8111-111111111111@node.test:443#HK`,
            linkTargets: ['clash']
        })).rejects.toThrow(/Only finalized conversion snapshots/);

        await expect(service.saveConversionSnapshot({
            kind: 'convert',
            input: `${VLESS_PREFIX}11111111-1111-4111-8111-111111111111@node.test:443#HK`,
            linkTargets: []
        })).rejects.toThrow(/At least one generated subscription link target/);

        await expect(service.saveConversionSnapshot({
            kind: 'convert',
            input: '   ',
            linkTargets: ['clash']
        })).rejects.toThrow(/cannot be empty/);
    });

    it('stores snapshots newest-first, deduplicates same-day identical payloads, and prunes excess entries', async () => {
        const kv = new MemoryKVAdapter();
        const service = new SnapshotHistoryService(kv, { maxEntries: 2 });

        const first = await service.saveConversionSnapshot({
            kind: 'convert',
            createdAt: Date.parse('2026-12-15T08:00:00Z'),
            dateKey: '2026-12-15',
            input: `${HTTPS_PREFIX}sub-a.test/feed`,
            config: { clashMode: 'standard', groupByCountry: true },
            linkTargets: ['clash', 'singbox']
        });

        // Same day & identical payload with shortCode update -> updates existing record in place.
        const updatedFirst = await service.saveConversionSnapshot({
            kind: 'convert',
            createdAt: Date.parse('2026-12-15T09:00:00Z'),
            dateKey: '2026-12-15',
            input: `${HTTPS_PREFIX}sub-a.test/feed`,
            config: { clashMode: 'standard', groupByCountry: true },
            linkTargets: ['clash', 'singbox'],
            shortCode: 'my-fixed-code',
            shortened: true
        });
        expect(updatedFirst.id).toBe(first.id);
        expect(updatedFirst.shortened).toBe(true);
        expect(updatedFirst.shortCode).toBe('my-fixed-code');

        const second = await service.saveConversionSnapshot({
            kind: 'convert',
            createdAt: Date.parse('2026-12-16T10:00:00Z'),
            dateKey: '2026-12-16',
            input: `${HTTPS_PREFIX}sub-b.test/feed`,
            config: { clashMode: 'inline', dedupeNodes: false },
            linkTargets: ['clash']
        });

        const third = await service.saveConversionSnapshot({
            kind: 'convert',
            createdAt: Date.parse('2026-12-17T11:00:00Z'),
            dateKey: '2026-12-17',
            input: `${HTTPS_PREFIX}sub-c.test/feed`,
            config: { clashMode: 'standard' },
            linkTargets: ['clash', 'xray']
        });

        const list = await service.listSnapshots();
        expect(list.map(i => i.id)).toEqual([third.id, second.id]);

        // Evicted first item should also be deleted from KV.
        expect(await service.getSnapshot(first.id)).toBeNull();

        const restoredSecond = await service.getSnapshot(second.id);
        expect(restoredSecond?.payload.input).toBe(`${HTTPS_PREFIX}sub-b.test/feed`);
        expect(restoredSecond?.payload.config.clashMode).toBe('inline');
        expect(restoredSecond?.payload.config.dedupeNodes).toBe(false);

        const deleted = await service.deleteSnapshot(second.id);
        expect(deleted).toBe(true);
        expect(await service.getSnapshot(second.id)).toBeNull();

        // Regenerating identical subscription link on a later date reuses existing snapshot ID with zero KV writes
        const putSpy = vi.spyOn(kv, 'put');
        const sizeBeforeRepeat = kv.store.size;
        const repeatedCrossDay = await service.saveConversionSnapshot({
            kind: 'convert',
            createdAt: Date.parse('2026-12-18T12:00:00Z'),
            dateKey: '2026-12-18',
            input: `${HTTPS_PREFIX}sub-c.test/feed`,
            config: { clashMode: 'standard' },
            linkTargets: ['xray', 'clash']
        });
        expect(repeatedCrossDay.id).toBe(third.id);
        expect(repeatedCrossDay.deduped).toBe(true);
        expect(putSpy).not.toHaveBeenCalled();
        expect(kv.store.size).toBe(sizeBeforeRepeat);
    });
});

describe('/api/snapshots routes', () => {
    it('supports full CRUD with KV and degrades cleanly when KV is unbound', async () => {
        const kv = new MemoryKVAdapter();
        const app = createApp({ kv });

        const createRes = await app.request(`${LOCAL_ORIGIN}/api/snapshots`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                kind: 'convert',
                dateKey: '2026-12-17',
                input: `${VLESS_PREFIX}11111111-1111-4111-8111-111111111111@node.test:443#JP`,
                config: { clashMode: 'standard', excludeNodes: '过期' },
                linkTargets: ['clash', 'singbox', 'surge', 'xray']
            })
        });
        expect(createRes.status).toBe(201);
        const created = await createRes.json();
        expect(created.item.scope).toBe('synced');
        expect(created.item.dateKey).toBe('2026-12-17');

        // Duplicate POST with identical subscription link returns 200 deduped:true without adding a second record
        const dupRes = await app.request(`${LOCAL_ORIGIN}/api/snapshots`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                kind: 'convert',
                dateKey: '2026-12-18',
                input: `${VLESS_PREFIX}11111111-1111-4111-8111-111111111111@node.test:443#JP`,
                config: { clashMode: 'standard', excludeNodes: '过期' },
                linkTargets: ['xray', 'surge', 'singbox', 'clash']
            })
        });
        expect(dupRes.status).toBe(200);
        const dupBody = await dupRes.json();
        expect(dupBody.deduped).toBe(true);
        expect(dupBody.item.id).toBe(created.item.id);

        const listRes = await app.request(`${LOCAL_ORIGIN}/api/snapshots`);
        expect(listRes.status).toBe(200);
        const listData = await listRes.json();
        expect(listData.synced).toBe(true);
        expect(listData.items.length).toBe(1);

        const getRes = await app.request(`${LOCAL_ORIGIN}/api/snapshots/${created.item.id}`);
        expect(getRes.status).toBe(200);
        const detail = await getRes.json();
        expect(detail.payload.input).toContain('node.test:443#JP');
        expect(detail.payload.config.excludeNodes).toBe('过期');

        const delRes = await app.request(`${LOCAL_ORIGIN}/api/snapshots/${created.item.id}`, {
            method: 'DELETE',
            headers: { 'Content-Type': 'application/json' }
        });
        expect(delRes.status).toBe(200);
        const afterDel = await app.request(`${LOCAL_ORIGIN}/api/snapshots/${created.item.id}`);
        expect(afterDel.status).toBe(404);

        // No KV bound -> GET returns synced: false, POST returns 503.
        const appNoKv = createApp({ kv: null });
        const noKvList = await appNoKv.request(`${LOCAL_ORIGIN}/api/snapshots`);
        expect(noKvList.status).toBe(200);
        expect(await noKvList.json()).toEqual({ synced: false, items: [] });

        const noKvPost = await appNoKv.request(`${LOCAL_ORIGIN}/api/snapshots`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                kind: 'convert',
                input: `${VLESS_PREFIX}11111111-1111-4111-8111-111111111111@node.test:443#JP`,
                linkTargets: ['clash']
            })
        });
        expect(noKvPost.status).toBe(503);
    });

    it('protects /api/snapshots in privateMode and accepts authenticated JSON requests', async () => {
        const kv = new MemoryKVAdapter();
        const password = 'test-secret-password-123456';
        const authHeader = `Basic ${btoa(`admin:${password}`)}`;
        const app = createApp({
            kv,
            config: { privateMode: true, adminPassword: password }
        });

        const unauth = await app.request(`${LOCAL_ORIGIN}/api/snapshots`);
        expect(unauth.status).toBe(401);

        const authedPost = await app.request(`${LOCAL_ORIGIN}/api/snapshots`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Authorization: authHeader,
                Origin: LOCAL_ORIGIN
            },
            body: JSON.stringify({
                kind: 'convert',
                input: `${VLESS_PREFIX}11111111-1111-4111-8111-111111111111@node.test:443#SG`,
                config: { clashMode: 'inline' },
                linkTargets: ['clash']
            })
        });
        expect(authedPost.status).toBe(201);
        const { item } = await authedPost.json();

        const authedDelete = await app.request(`${LOCAL_ORIGIN}/api/snapshots/${item.id}`, {
            method: 'DELETE',
            headers: {
                'Content-Type': 'application/json',
                Authorization: authHeader,
                Origin: LOCAL_ORIGIN
            }
        });
        expect(authedDelete.status).toBe(200);
    });
});

describe('formLogic snapshot lifecycle', () => {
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

        const storage = createMemoryStorage();
        const dispatchedEvents = [];
        globalThis.localStorage = storage;
        globalThis.CustomEvent = class FakeCustomEvent {
            constructor(type, init = {}) {
                this.type = type;
                this.detail = init.detail;
            }
        };
        globalThis.window = {
            location: { origin: WEB_ORIGIN, href: `${WEB_ORIGIN}/`, search: '' },
            history: { replaceState: vi.fn() },
            APP_TRANSLATIONS: {
                processing: '处理中',
                convert: '生成订阅链接',
                shortenLinks: '生成固定短链',
                shortening: '发布中',
                showFullLinks: '显示完整链接',
                errorGeneratingLinks: '生成失败',
                shortenFailed: '短链失败'
            },
            PREDEFINED_RULE_SETS: {
                minimal: ['Ad Block'],
                balanced: ['Ad Block', 'Google'],
                comprehensive: ['Ad Block', 'Google', 'AI Services']
            },
            APP_LANG: 'zh-CN',
            dispatchEvent: (ev) => { dispatchedEvents.push(ev); },
            _dispatchedEvents: dispatchedEvents
        };
        globalThis.document = {
            querySelector: (sel) => {
                if (sel === 'input[name="customRules"]') {
                    return { value: JSON.stringify([{ name: 'Work', domain_suffix: 'corp.test' }]) };
                }
                return null;
            },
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

    it('keeps previewNodes local-only, syncs submitForm to backend, and restores full state with prominent snapshot banner state', async () => {
        const kv = new MemoryKVAdapter();
        const app = createApp({ kv });
        const snapshotPosts = [];

        globalThis.fetch = vi.fn(async (url, init = {}) => {
            const urlStr = String(url);
            if (urlStr === '/api/preview') {
                return new Response(JSON.stringify({
                    nodeCount: 2,
                    sources: [{ index: 1, status: 'ok', nodeCount: 2 }],
                    nodes: [
                        { name: 'JP-1', protocol: 'vless', region: '日本', sourceIndex: 1 },
                        { name: 'SG-1', protocol: 'trojan', region: '新加坡', sourceIndex: 1 }
                    ],
                    protocolCounts: { vless: 1, trojan: 1 },
                    regionCounts: { 日本: 1, 新加坡: 1 },
                    warnings: []
                }), { status: 200, headers: { 'Content-Type': 'application/json' } });
            }
            if (urlStr.startsWith('/api/snapshots')) {
                if ((init.method || 'GET').toUpperCase() === 'POST') {
                    snapshotPosts.push(JSON.parse(init.body));
                }
                return app.request(`${LOCAL_ORIGIN}${urlStr}`, init);
            }
            return new Response('Not Found', { status: 404 });
        });

        formLogicFn();
        const vm = window.formData();
        const watchers = new Map();
        vm.$watch = (prop, cb) => { watchers.set(prop, cb); };
        vm.init();
        await new Promise((r) => setTimeout(r, 10));

        // 1. Preview nodes -> recorded ONLY locally, never synced to backend.
        vm.input = `${VLESS_PREFIX}11111111-1111-4111-8111-111111111111@preview.test:443#JP-Preview`;
        vm.clashMode = 'standard';
        vm.excludeNodes = '过期';
        await vm.previewNodes();
        await new Promise((r) => setTimeout(r, 20));

        expect(snapshotPosts.length).toBe(0);
        expect(vm.localSnapshots.length).toBe(1);
        expect(vm.localSnapshots[0].scope).toBe('local');
        expect(vm.localSnapshots[0].kind).toBe('preview');
        expect(vm.localSnapshots[0].encodedPayload).toMatch(/^(gz1|raw1):/);

        // 2. Final conversion -> synced to backend KV.
        vm.input = `${VLESS_PREFIX}11111111-1111-4111-8111-111111111111@prod.test:443#SG-Prod`;
        vm.groupByCountry = true;
        vm.customUA = 'clash.meta';
        await vm.submitForm();
        await new Promise((r) => setTimeout(r, 20));

        expect(snapshotPosts.length).toBe(1);
        expect(snapshotPosts[0].kind).toBe('convert');
        expect(snapshotPosts[0].linkTargets).toEqual(['xray', 'singbox', 'clash', 'surge']);
        expect(vm.syncedSnapshots.length).toBe(1);
        expect(vm.syncedSnapshots[0].scope).toBe('synced');

        // 3. Reverse-chronological date groups combine synced & local newest-first.
        const groups = vm.getSnapshotDateGroups();
        expect(groups.length).toBe(1);
        expect(groups[0].items.length).toBe(2);
        expect(groups[0].items[0].createdAt).toBeGreaterThanOrEqual(groups[0].items[1].createdAt);

        // 4. Modify current workspace, then restore the earlier synced conversion snapshot.
        vm.input = `${VLESS_PREFIX}22222222-2222-4222-8222-222222222222@draft.test:443#Draft`;
        vm.groupByCountry = false;
        vm.customUA = '';

        const restored = await vm.restoreSnapshot(vm.syncedSnapshots[0]);
        expect(restored).toBe(true);
        expect(vm.input).toContain('prod.test:443#SG-Prod');
        expect(vm.groupByCountry).toBe(true);
        expect(vm.customUA).toBe('clash.meta');
        expect(vm.excludeNodes).toBe('过期');
        expect(vm.activeSnapshot).toBeTruthy();
        expect(vm.activeSnapshot.dirty).toBe(false);
        expect(vm.preSnapshotDraft?.input).toContain('draft.test:443#Draft');
        expect(window._dispatchedEvents.some(e => e.type === 'restore-custom-rules')).toBe(true);

        // 5. Editing after restore marks activeSnapshot as dirty.
        vm.input = `${vm.input}\n# edited`;
        watchers.get('input')(vm.input);
        expect(vm.activeSnapshot.dirty).toBe(true);

        // 6. Exiting snapshot mode directly reverts workspace back to pre-snapshot draft.
        vm.exitSnapshotMode();
        expect(vm.input).toContain('draft.test:443#Draft');
        expect(vm.groupByCountry).toBe(false);
        expect(vm.activeSnapshot).toBeNull();
        expect(vm.preSnapshotDraft).toBeNull();

        // 7. Adopting a restored snapshot keeps snapshot content and dismisses snapshot banner.
        await vm.restoreSnapshot(vm.syncedSnapshots[0]);
        expect(vm.activeSnapshot).toBeTruthy();
        vm.adoptSnapshotForEditing();
        expect(vm.activeSnapshot).toBeNull();
        expect(vm.preSnapshotDraft).toBeNull();
        expect(vm.input).toContain('prod.test:443#SG-Prod');
        expect(vm.groupByCountry).toBe(true);
    });
});
