import { generateWebPath } from '../utils.js';
import {
    compressSnapshotPayload,
    decompressSnapshotPayload,
    computePayloadFingerprint
} from '../utils/snapshotCompression.js';
import { compactMixedInput, compactExcludeRules } from '../utils/commentProcessor.js';
import { InvalidPayloadError, MissingDependencyError } from './errors.js';

const SNAPSHOT_INDEX_KEY = 'subsinker:snapshots:index:v1';
const LEGACY_SNAPSHOT_INDEX_KEY = 'xuker:snapshots:index:v1';
const SNAPSHOT_ITEM_PREFIX = 'subsinker:snapshots:item:';
const LEGACY_SNAPSHOT_ITEM_PREFIX = 'xuker:snapshots:item:';
const DEFAULT_MAX_SNAPSHOTS = 50;
const MAX_RAW_PAYLOAD_BYTES = 512 * 1024; // 512 KiB safety ceiling per snapshot
const ALLOWED_LINK_TARGETS = new Set(['clash', 'singbox', 'surge', 'xray']);

function formatDateKey(timestampMs) {
    const d = new Date(timestampMs);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
}

function sanitizeConfigSnapshot(rawConfig = {}) {
    if (!rawConfig || typeof rawConfig !== 'object' || Array.isArray(rawConfig)) {
        return {};
    }
    const rawInterval = Number(String(rawConfig.updateIntervalHours || '').trim());
    const validInterval = Number.isInteger(rawInterval) && rawInterval >= 1 && rawInterval <= 8760
        ? String(rawInterval)
        : '';
    return {
        clashMode: (rawConfig.clashMode === 'inline' || rawConfig.clashMode === 'smart') ? 'inline' : 'custom',
        dedupeNodes: rawConfig.dedupeNodes !== false,
        filterInfoNodes: Boolean(rawConfig.filterInfoNodes),
        excludeNodes: typeof rawConfig.excludeNodes === 'string' ? rawConfig.excludeNodes : '',
        nodeReplace: typeof rawConfig.nodeReplace === 'string' ? rawConfig.nodeReplace : '',
        nodeRename: typeof rawConfig.nodeRename === 'string' ? rawConfig.nodeRename : '',
        updateIntervalHours: validInterval,
        rulesetMirror: typeof rawConfig.rulesetMirror === 'string' && rawConfig.rulesetMirror ? rawConfig.rulesetMirror : 'gh-proxy',
        clientOnlyShortLink: Boolean(rawConfig.clientOnlyShortLink),
        selectedRules: Array.isArray(rawConfig.selectedRules) ? rawConfig.selectedRules.map(String) : [],
        selectedPredefinedRule: typeof rawConfig.selectedPredefinedRule === 'string' ? rawConfig.selectedPredefinedRule : 'balanced',
        customRules: Array.isArray(rawConfig.customRules) ? rawConfig.customRules : [],
        ...(typeof rawConfig.customRulesJson === 'string' && rawConfig.customRulesJson.trim() && rawConfig.customRulesJson.trim() !== '[]'
            ? { customRulesJson: rawConfig.customRulesJson }
            : {}),
        groupByCountry: Boolean(rawConfig.groupByCountry),
        includeAutoSelect: rawConfig.includeAutoSelect !== false,
        expandProviders: Boolean(rawConfig.expandProviders),
        enableClashUI: Boolean(rawConfig.enableClashUI),
        externalController: typeof rawConfig.externalController === 'string' ? rawConfig.externalController : '',
        externalUiDownloadUrl: typeof rawConfig.externalUiDownloadUrl === 'string' ? rawConfig.externalUiDownloadUrl : '',
        customUA: typeof rawConfig.customUA === 'string' ? rawConfig.customUA : '',
        configType: ['singbox', 'clash', 'surge'].includes(rawConfig.configType) ? rawConfig.configType : 'singbox',
        configEditor: typeof rawConfig.configEditor === 'string' ? rawConfig.configEditor : '',
        currentConfigId: typeof rawConfig.currentConfigId === 'string' ? rawConfig.currentConfigId : '',
        customShortCode: typeof rawConfig.customShortCode === 'string' ? rawConfig.customShortCode : ''
    };
}

function buildEffectiveLinkDescriptor(input, config, linkTargets) {
    const normalizedInput = compactMixedInput(String(input || '')) || String(input || '').replace(/\r\n/g, '\n').trim();
    const normalizedTargets = [...linkTargets].sort();
    const base = {
        input: normalizedInput,
        targets: normalizedTargets,
        clashMode: config.clashMode,
        dedupeNodes: config.dedupeNodes,
        filterInfoNodes: config.filterInfoNodes,
        excludeNodes: compactExcludeRules(String(config.excludeNodes || '')),
        ...(config.nodeReplace ? { nodeReplace: String(config.nodeReplace).trim() } : {}),
        ...(config.nodeRename ? { nodeRename: String(config.nodeRename).trim() } : {}),
        ...(config.updateIntervalHours ? { updateIntervalHours: String(config.updateIntervalHours).trim() } : {}),
        ...(config.clientOnlyShortLink ? { clientOnlyShortLink: true } : {})
    };
    if (config.clashMode !== 'inline') {
        return JSON.stringify({
            ...base,
            ...(config.rulesetMirror && config.rulesetMirror !== 'gh-proxy' ? { rulesetMirror: config.rulesetMirror } : {}),
            selectedRules: [...(config.selectedRules || [])].sort(),
            selectedPredefinedRule: config.selectedPredefinedRule,
            customRules: config.customRules || [],
            groupByCountry: config.groupByCountry,
            includeAutoSelect: config.includeAutoSelect,
            expandProviders: config.expandProviders,
            enableClashUI: config.enableClashUI,
            externalController: config.externalController,
            externalUiDownloadUrl: config.externalUiDownloadUrl,
            customUA: config.customUA,
            currentConfigId: config.currentConfigId
        });
    }
    return JSON.stringify(base);
}

function sanitizeLinkTargets(targets) {
    if (!Array.isArray(targets)) return [];
    const seen = new Set();
    const out = [];
    for (const item of targets) {
        const key = String(item || '').trim().toLowerCase();
        if (ALLOWED_LINK_TARGETS.has(key) && !seen.has(key)) {
            seen.add(key);
            out.push(key);
        }
    }
    return out;
}

export class SnapshotHistoryService {
    constructor(kv, options = {}) {
        this.kv = kv;
        this.maxEntries = Number.isInteger(options.maxEntries) && options.maxEntries > 0
            ? options.maxEntries
            : DEFAULT_MAX_SNAPSHOTS;
        this.ttlSeconds = options.snapshotTtlSeconds || null;
    }

    ensureKv() {
        if (!this.kv) {
            throw new MissingDependencyError('Snapshot history requires a KV store');
        }
        return this.kv;
    }

    async readIndex() {
        const kv = this.ensureKv();
        const raw = (await kv.get(SNAPSHOT_INDEX_KEY)) || (await kv.get(LEGACY_SNAPSHOT_INDEX_KEY));
        if (!raw) return [];
        try {
            const parsed = JSON.parse(raw);
            if (!Array.isArray(parsed)) return [];
            return parsed.sort((a, b) => (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0));
        } catch {
            return [];
        }
    }

    async writeIndex(items) {
        const kv = this.ensureKv();
        const sorted = [...items].sort((a, b) => (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0));
        const putOptions = this.ttlSeconds ? { expirationTtl: this.ttlSeconds } : undefined;
        await kv.put(SNAPSHOT_INDEX_KEY, JSON.stringify(sorted), putOptions);
    }

    async listSnapshots() {
        return this.readIndex();
    }

    async saveConversionSnapshot(body = {}) {
        const kv = this.ensureKv();
        const kind = body.kind === 'convert' ? 'convert' : String(body.kind || '');
        if (kind !== 'convert') {
            throw new InvalidPayloadError('Only finalized conversion snapshots can be synced to backend storage');
        }

        const linkTargets = sanitizeLinkTargets(body.linkTargets);
        if (linkTargets.length === 0) {
            throw new InvalidPayloadError('At least one generated subscription link target is required');
        }

        const input = typeof body.input === 'string' ? body.input : '';
        if (!input.trim()) {
            throw new InvalidPayloadError('Snapshot input source cannot be empty');
        }

        const shortCode = typeof body.shortCode === 'string' ? body.shortCode.trim().slice(0, 128) : '';
        const shortened = Boolean(body.shortened && shortCode);
        const config = sanitizeConfigSnapshot({
            ...(body.config && typeof body.config === 'object' ? body.config : {}),
            ...(shortCode ? { customShortCode: shortCode } : {})
        });
        const payload = { input, config };
        const serializedPayload = JSON.stringify(payload);
        if (new TextEncoder().encode(serializedPayload).byteLength > MAX_RAW_PAYLOAD_BYTES) {
            throw new InvalidPayloadError('Snapshot payload exceeds size limit (512 KiB)');
        }

        // Fingerprint represents the effective generated subscription link across all dates.
        const effectiveDescriptor = buildEffectiveLinkDescriptor(input, config, linkTargets);
        const fingerprint = await computePayloadFingerprint(effectiveDescriptor);

        const now = Number.isFinite(Number(body.createdAt)) && Number(body.createdAt) > 0
            ? Number(body.createdAt)
            : Date.now();
        const dateKey = typeof body.dateKey === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.dateKey)
            ? body.dateKey
            : formatDateKey(now);

        const sourceCount = Number.isFinite(Number(body.sourceCount)) ? Math.max(0, Math.floor(Number(body.sourceCount))) : 0;
        const nodeCount = Number.isFinite(Number(body.nodeCount)) ? Math.max(0, Math.floor(Number(body.nodeCount))) : 0;
        const summary = typeof body.summary === 'string' && body.summary.trim()
            ? body.summary.trim().slice(0, 160)
            : `${config.clashMode === 'inline' ? '纯净节点池' : '自定义订阅'}${sourceCount > 0 ? ` · ${sourceCount} 源` : ''}${nodeCount > 0 ? ` · ${nodeCount} 节点` : ''}`;

        const index = await this.readIndex();
        // Match across ALL dates so regenerating an identical subscription link never duplicates KV items.
        const existingIdx = index.findIndex(item => item.fingerprint === fingerprint);
        const putOptions = this.ttlSeconds ? { expirationTtl: this.ttlSeconds } : undefined;

        if (existingIdx >= 0) {
            const existing = index[existingIdx];
            const itemKey = `${SNAPSHOT_ITEM_PREFIX}${existing.id}`;
            const mergedShortCode = shortCode || existing.shortCode || '';
            const mergedShortened = Boolean(shortened || existing.shortened);
            const hasNewShortMeta = mergedShortCode !== (existing.shortCode || '')
                || mergedShortened !== Boolean(existing.shortened);
            const hasNewCounts = (nodeCount > 0 && nodeCount !== existing.nodeCount)
                || (sourceCount > 0 && sourceCount !== existing.sourceCount);
            const existingStored = (await kv.get(itemKey)) || (await kv.get(`${LEGACY_SNAPSHOT_ITEM_PREFIX}${existing.id}`));
            const compressed = await compressSnapshotPayload(serializedPayload);

            // Zero-write fast path: identical link & identical compressed snapshot text already at top.
            if (
                existingIdx === 0 &&
                !hasNewShortMeta &&
                !hasNewCounts &&
                existingStored &&
                existingStored === compressed.encoded &&
                !this.ttlSeconds
            ) {
                return { ...existing, deduped: true };
            }
            const record = {
                ...existing,
                createdAt: existingIdx === 0 && !hasNewShortMeta ? existing.createdAt : now,
                dateKey: existingIdx === 0 && !hasNewShortMeta ? existing.dateKey : dateKey,
                scope: 'synced',
                kind: 'convert',
                clashMode: config.clashMode,
                linkTargets,
                sourceCount: sourceCount || existing.sourceCount || 0,
                nodeCount: nodeCount || existing.nodeCount || 0,
                shortCode: mergedShortCode,
                shortened: mergedShortened,
                fingerprint,
                encoding: compressed.encoding,
                rawBytes: compressed.rawBytes,
                storedBytes: compressed.storedBytes,
                savedRatio: compressed.savedRatio,
                summary
            };

            // Remove ALL entries sharing this fingerprint (in case older history had multi-day duplicates)
            const duplicateIds = [];
            for (let i = index.length - 1; i >= 0; i--) {
                if (index[i].fingerprint === fingerprint) {
                    if (index[i].id !== existing.id) {
                        duplicateIds.push(index[i].id);
                    }
                    index.splice(i, 1);
                }
            }
            index.unshift(record);

            if (!existingStored || existingStored !== compressed.encoded || this.ttlSeconds) {
                await kv.put(itemKey, compressed.encoded, putOptions);
            }
            await this.writeIndex(index);

            if (duplicateIds.length > 0 && typeof kv.delete === 'function') {
                await Promise.allSettled(duplicateIds.map(dupId => kv.delete(`${SNAPSHOT_ITEM_PREFIX}${dupId}`)));
            }
            return { ...record, deduped: true };
        }

        const compressed = await compressSnapshotPayload(serializedPayload);
        const id = `snap_${dateKey.replace(/-/g, '')}_${generateWebPath(8)}`;
        const record = {
            id,
            createdAt: now,
            dateKey,
            scope: 'synced',
            kind: 'convert',
            clashMode: config.clashMode,
            linkTargets,
            sourceCount,
            nodeCount,
            shortCode,
            shortened,
            fingerprint,
            encoding: compressed.encoding,
            rawBytes: compressed.rawBytes,
            storedBytes: compressed.storedBytes,
            savedRatio: compressed.savedRatio,
            summary
        };
        await kv.put(`${SNAPSHOT_ITEM_PREFIX}${id}`, compressed.encoded, putOptions);
        index.unshift(record);

        // Prune excess snapshots and clean up orphaned payload keys.
        const evicted = index.length > this.maxEntries ? index.splice(this.maxEntries) : [];
        await this.writeIndex(index);

        if (evicted.length > 0 && typeof kv.delete === 'function') {
            await Promise.allSettled(evicted.map(item => kv.delete(`${SNAPSHOT_ITEM_PREFIX}${item.id}`)));
        }

        return record;
    }

    async getSnapshot(id) {
        if (typeof id !== 'string' || !/^snap_[A-Za-z0-9_-]{8,64}$/.test(id)) {
            throw new InvalidPayloadError('Invalid snapshot ID');
        }
        const kv = this.ensureKv();
        const [index, primaryEncoded] = await Promise.all([
            this.readIndex(),
            kv.get(`${SNAPSHOT_ITEM_PREFIX}${id}`)
        ]);
        const encoded = primaryEncoded || (await kv.get(`${LEGACY_SNAPSHOT_ITEM_PREFIX}${id}`));
        const meta = index.find(item => item.id === id);
        if (!meta || !encoded) {
            return null;
        }
        const payload = await decompressSnapshotPayload(encoded);
        return { meta, payload };
    }

    async deleteSnapshot(id) {
        if (typeof id !== 'string' || !/^snap_[A-Za-z0-9_-]{8,64}$/.test(id)) {
            throw new InvalidPayloadError('Invalid snapshot ID');
        }
        const kv = this.ensureKv();
        const index = await this.readIndex();
        const nextIndex = index.filter(item => item.id !== id);
        const existed = nextIndex.length !== index.length;
        if (existed) {
            await this.writeIndex(nextIndex);
        }
        if (typeof kv.delete === 'function') {
            await Promise.allSettled([
                kv.delete(`${SNAPSHOT_ITEM_PREFIX}${id}`),
                kv.delete(`${LEGACY_SNAPSHOT_ITEM_PREFIX}${id}`)
            ]);
        }
        return existed;
    }
}
