import { generateWebPath } from '../utils.js';
import {
    compressSnapshotPayload,
    decompressSnapshotPayload,
    computePayloadFingerprint
} from '../utils/snapshotCompression.js';
import { InvalidPayloadError, MissingDependencyError } from './errors.js';

const SNAPSHOT_INDEX_KEY = 'xuker:snapshots:index:v1';
const SNAPSHOT_ITEM_PREFIX = 'xuker:snapshots:item:';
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
    return {
        clashMode: rawConfig.clashMode === 'inline' ? 'inline' : 'standard',
        dedupeNodes: rawConfig.dedupeNodes !== false,
        filterInfoNodes: Boolean(rawConfig.filterInfoNodes),
        excludeNodes: typeof rawConfig.excludeNodes === 'string' ? rawConfig.excludeNodes : '',
        selectedRules: Array.isArray(rawConfig.selectedRules) ? rawConfig.selectedRules.map(String) : [],
        selectedPredefinedRule: typeof rawConfig.selectedPredefinedRule === 'string' ? rawConfig.selectedPredefinedRule : 'balanced',
        customRules: Array.isArray(rawConfig.customRules) ? rawConfig.customRules : [],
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
        const raw = await kv.get(SNAPSHOT_INDEX_KEY);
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

        const config = sanitizeConfigSnapshot(body.config);
        const payload = { input, config };
        const serializedPayload = JSON.stringify(payload);
        if (new TextEncoder().encode(serializedPayload).byteLength > MAX_RAW_PAYLOAD_BYTES) {
            throw new InvalidPayloadError('Snapshot payload exceeds size limit (512 KiB)');
        }

        const [compressed, fingerprint] = await Promise.all([
            compressSnapshotPayload(serializedPayload),
            computePayloadFingerprint(serializedPayload)
        ]);

        const now = Number.isFinite(Number(body.createdAt)) && Number(body.createdAt) > 0
            ? Number(body.createdAt)
            : Date.now();
        const dateKey = typeof body.dateKey === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.dateKey)
            ? body.dateKey
            : formatDateKey(now);

        const sourceCount = Number.isFinite(Number(body.sourceCount)) ? Math.max(0, Math.floor(Number(body.sourceCount))) : 0;
        const nodeCount = Number.isFinite(Number(body.nodeCount)) ? Math.max(0, Math.floor(Number(body.nodeCount))) : 0;
        const shortCode = typeof body.shortCode === 'string' ? body.shortCode.trim().slice(0, 128) : '';
        const shortened = Boolean(body.shortened && shortCode);
        const summary = typeof body.summary === 'string' && body.summary.trim()
            ? body.summary.trim().slice(0, 160)
            : `${config.clashMode === 'inline' ? '完整节点' : '标准转换'}${sourceCount > 0 ? ` · ${sourceCount} 源` : ''}${nodeCount > 0 ? ` · ${nodeCount} 节点` : ''}`;

        const index = await this.readIndex();
        const existingIdx = index.findIndex(item => item.dateKey === dateKey && item.fingerprint === fingerprint);

        const putOptions = this.ttlSeconds ? { expirationTtl: this.ttlSeconds } : undefined;
        let record;

        if (existingIdx >= 0) {
            const existing = index[existingIdx];
            record = {
                ...existing,
                createdAt: now,
                dateKey,
                scope: 'synced',
                kind: 'convert',
                clashMode: config.clashMode,
                linkTargets,
                sourceCount: sourceCount || existing.sourceCount || 0,
                nodeCount: nodeCount || existing.nodeCount || 0,
                shortCode: shortCode || existing.shortCode || '',
                shortened: shortened || existing.shortened || false,
                encoding: compressed.encoding,
                rawBytes: compressed.rawBytes,
                storedBytes: compressed.storedBytes,
                savedRatio: compressed.savedRatio,
                summary
            };
            index.splice(existingIdx, 1);
            index.unshift(record);
            // Refresh item payload in case TTL or compression changed.
            await kv.put(`${SNAPSHOT_ITEM_PREFIX}${record.id}`, compressed.encoded, putOptions);
        } else {
            const id = `snap_${dateKey.replace(/-/g, '')}_${generateWebPath(8)}`;
            record = {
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
        }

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
        const [index, encoded] = await Promise.all([
            this.readIndex(),
            kv.get(`${SNAPSHOT_ITEM_PREFIX}${id}`)
        ]);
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
            await kv.delete(`${SNAPSHOT_ITEM_PREFIX}${id}`);
        }
        return existed;
    }
}
