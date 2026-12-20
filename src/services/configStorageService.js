import yaml from 'js-yaml';
import { generateWebPath } from '../utils.js';
import { stripCommentsPreservingLines, stripJsoncComments } from '../utils/commentProcessor.js';
import { InvalidPayloadError, MissingDependencyError } from './errors.js';

const CONFIG_HASH_INDEX_PREFIX = 'subsinker:config:idx:';
const encoder = new TextEncoder();

async function computeConfigDigest(type, normalizedJson) {
    const digest = await crypto.subtle.digest('SHA-256', encoder.encode(`${type}\u0000${normalizedJson}`));
    const bytes = new Uint8Array(digest);
    let hex = '';
    for (let i = 0; i < 16; i++) {
        hex += bytes[i].toString(16).padStart(2, '0');
    }
    return hex;
}

export class ConfigStorageService {
    constructor(kv, options = {}) {
        this.kv = kv;
        this.options = options;
    }

    ensureKv() {
        if (!this.kv) {
            throw new MissingDependencyError('Config storage requires a KV store');
        }
        return this.kv;
    }

    async getConfigById(configId) {
        const kv = this.ensureKv();
        const stored = await kv.get(configId);
        if (!stored) return null;
        try {
            return JSON.parse(stored);
        } catch {
            throw new InvalidPayloadError('Stored config is not valid JSON');
        }
    }

    async saveConfig(type, content) {
        if (!type) {
            throw new InvalidPayloadError('Missing config type');
        }

        const kv = this.ensureKv();
        const rawConfigString = this.serializeConfig(type, content);

        // Validate string is JSON and canonicalize whitespace before hashing/storing
        const parsed = JSON.parse(rawConfigString);
        const configString = JSON.stringify(parsed);

        const ttlSeconds = this.options.configTtlSeconds;
        const putOptions = ttlSeconds ? { expirationTtl: ttlSeconds } : undefined;
        const reverseKey = `${CONFIG_HASH_INDEX_PREFIX}${type}:${await computeConfigDigest(type, configString)}`;

        const existingId = await kv.get(reverseKey);
        if (existingId && existingId.startsWith(`${type}_`)) {
            const existingContent = await kv.get(existingId);
            if (existingContent === configString) {
                if (ttlSeconds) {
                    await Promise.all([
                        kv.put(existingId, configString, putOptions),
                        kv.put(reverseKey, existingId, putOptions)
                    ]);
                }
                return existingId;
            }
        }

        const configId = `${type}_${generateWebPath(8)}`;
        await kv.put(configId, configString, putOptions);
        await kv.put(reverseKey, configId, putOptions);
        return configId;
    }

    serializeConfig(type, content) {
        if (type === 'clash') {
            if (typeof content === 'string') {
                const cleaned = stripCommentsPreservingLines(content);
                if (cleaned.trim().startsWith('-') || cleaned.includes(':')) {
                    const yamlConfig = yaml.load(cleaned);
                    return JSON.stringify(yamlConfig);
                }
            }
            return typeof content === 'object' ? JSON.stringify(content) : stripJsoncComments(String(content));
        }

        if (typeof content === 'object') {
            return JSON.stringify(content);
        }
        if (typeof content === 'string') {
            return stripJsoncComments(content);
        }
        throw new InvalidPayloadError('Unsupported config content type');
    }
}
