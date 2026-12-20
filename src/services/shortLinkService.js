import { MissingDependencyError } from './errors.js';

const SHORTLINK_HASH_INDEX_PREFIX = 'subsinker:shortlink:idx:';
const encoder = new TextEncoder();

export function canonicalizeQueryString(rawQuery = '') {
    const str = String(rawQuery || '').trim();
    if (!str) return '';
    const withoutQuestion = str.startsWith('?') ? str.slice(1) : str;
    if (!withoutQuestion) return '';
    const params = new URLSearchParams(withoutQuestion);
    const entries = Array.from(params.entries()).sort((a, b) =>
        a[0].localeCompare(b[0]) || a[1].localeCompare(b[1])
    );
    const sorted = new URLSearchParams();
    for (const [k, v] of entries) {
        sorted.append(k, v);
    }
    const serialized = sorted.toString();
    return serialized ? `?${serialized}` : '';
}

async function computeQueryHash(canonicalQuery) {
    const digest = await crypto.subtle.digest('SHA-256', encoder.encode(canonicalQuery));
    const bytes = new Uint8Array(digest);
    let hex = '';
    for (let i = 0; i < 16; i++) {
        hex += bytes[i].toString(16).padStart(2, '0');
    }
    return hex;
}

export class ShortLinkService {
    constructor(kv, options = {}) {
        this.kv = kv;
        this.options = options;
    }

    ensureKv() {
        if (!this.kv) {
            throw new MissingDependencyError('Short link service requires a KV store');
        }
        return this.kv;
    }

    async createShortLink(queryString, providedCode, options = {}) {
        const kv = this.ensureKv();
        const ttl = this.options.shortLinkTtlSeconds;
        const putOptions = ttl ? { expirationTtl: ttl } : undefined;
        const canonical = canonicalizeQueryString(queryString);
        const reverseKey = canonical
            ? `${SHORTLINK_HASH_INDEX_PREFIX}${await computeQueryHash(canonical)}`
            : '';

        const revokeCode = typeof options?.revokeCode === 'string' ? options.revokeCode.trim() : '';
        if (revokeCode && revokeCode !== providedCode) {
            await this.revokeShortCode(revokeCode);
        }

        if (providedCode) {
            const existingPayload = await kv.get(providedCode);
            if (existingPayload === queryString && !ttl) {
                if (reverseKey) {
                    const indexedCode = await kv.get(reverseKey);
                    if (!indexedCode) {
                        await kv.put(reverseKey, providedCode);
                    }
                }
                return providedCode;
            }

            if (existingPayload && existingPayload !== queryString && typeof kv.delete === 'function') {
                const oldCanonical = canonicalizeQueryString(existingPayload);
                if (oldCanonical) {
                    const oldReverseKey = `${SHORTLINK_HASH_INDEX_PREFIX}${await computeQueryHash(oldCanonical)}`;
                    const oldIndexed = await kv.get(oldReverseKey);
                    if (oldIndexed === providedCode) {
                        await kv.delete(oldReverseKey);
                    }
                }
            }

            await kv.put(providedCode, queryString, putOptions);
            if (reverseKey) {
                await kv.put(reverseKey, providedCode, putOptions);
            }
            return providedCode;
        }

        // Reuse existing random short code unless an explicit credential rotation was requested.
        if (reverseKey && !options?.forceRotate) {
            const existingCode = await kv.get(reverseKey);
            if (existingCode && /^[A-Za-z0-9_-]{24,128}$/.test(existingCode)) {
                const storedQuery = await kv.get(existingCode);
                if (storedQuery && canonicalizeQueryString(storedQuery) === canonical) {
                    if (ttl) {
                        await Promise.all([
                            kv.put(existingCode, storedQuery, putOptions),
                            kv.put(reverseKey, existingCode, putOptions)
                        ]);
                    }
                    return existingCode;
                }
            }
        }

        // Subscription URLs are bearer credentials; avoid predictable short codes.
        const shortCode = crypto.randomUUID().replaceAll('-', '');
        await kv.put(shortCode, queryString, putOptions);
        if (reverseKey) {
            await kv.put(reverseKey, shortCode, putOptions);
        }
        return shortCode;
    }

    async revokeShortCode(code) {
        const kv = this.ensureKv();
        const trimmed = typeof code === 'string' ? code.trim() : '';
        if (!trimmed || typeof kv.delete !== 'function') return false;
        const existingPayload = await kv.get(trimmed);
        if (existingPayload) {
            const oldCanonical = canonicalizeQueryString(existingPayload);
            if (oldCanonical) {
                const oldReverseKey = `${SHORTLINK_HASH_INDEX_PREFIX}${await computeQueryHash(oldCanonical)}`;
                const indexed = await kv.get(oldReverseKey);
                if (indexed === trimmed) {
                    await kv.delete(oldReverseKey);
                }
            }
        }
        await kv.delete(trimmed);
        return Boolean(existingPayload);
    }

    async resolveShortCode(code) {
        const kv = this.ensureKv();
        return kv.get(code);
    }
}
