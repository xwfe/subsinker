const encoder = new TextEncoder();
const decoder = new TextDecoder();

const GZIP_PREFIX = 'gz1:';
const RAW_PREFIX = 'raw1:';

function bytesToBase64Url(bytes) {
    let binary = '';
    const chunkSize = 0x8000;
    for (let i = 0; i < bytes.length; i += chunkSize) {
        const sub = bytes.subarray(i, i + chunkSize);
        binary += String.fromCharCode(...sub);
    }
    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(str) {
    const normalized = str.replace(/-/g, '+').replace(/_/g, '/');
    const padLen = (4 - (normalized.length % 4)) % 4;
    const binary = atob(normalized + '='.repeat(padLen));
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
}

async function readStreamToBytes(stream) {
    const reader = stream.getReader();
    const chunks = [];
    let total = 0;
    while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value);
        total += value.byteLength;
    }
    const merged = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
        merged.set(chunk, offset);
        offset += chunk.byteLength;
    }
    return merged;
}

export async function compressSnapshotPayload(payload) {
    const json = typeof payload === 'string' ? payload : JSON.stringify(payload);
    const rawBytes = encoder.encode(json);

    if (typeof CompressionStream === 'function') {
        try {
            const cs = new CompressionStream('gzip');
            const writer = cs.writable.getWriter();
            const writePromise = writer.write(rawBytes).then(() => writer.close());
            const [compressedBytes] = await Promise.all([
                readStreamToBytes(cs.readable),
                writePromise
            ]);
            const gzEncoded = `${GZIP_PREFIX}${bytesToBase64Url(compressedBytes)}`;
            // Only keep gzip encoding when it actually reduces stored character size.
            if (gzEncoded.length < json.length) {
                const storedBytes = gzEncoded.length;
                return {
                    encoded: gzEncoded,
                    encoding: 'gzip',
                    rawBytes: rawBytes.byteLength,
                    storedBytes,
                    savedRatio: rawBytes.byteLength > 0
                        ? Math.max(0, Number(((rawBytes.byteLength - storedBytes) / rawBytes.byteLength).toFixed(3)))
                        : 0
                };
            }
        } catch {
            // Fall through to raw encoding if stream compression is unavailable in the runtime.
        }
    }

    const rawEncoded = `${RAW_PREFIX}${json}`;
    return {
        encoded: rawEncoded,
        encoding: 'raw',
        rawBytes: rawBytes.byteLength,
        storedBytes: rawBytes.byteLength,
        savedRatio: 0
    };
}

export async function decompressSnapshotPayload(encoded) {
    if (typeof encoded !== 'string' || !encoded) {
        throw new Error('Empty snapshot payload');
    }

    if (encoded.startsWith(GZIP_PREFIX)) {
        if (typeof DecompressionStream !== 'function') {
            throw new Error('Runtime does not support gzip decompression');
        }
        const compressedBytes = base64UrlToBytes(encoded.slice(GZIP_PREFIX.length));
        const ds = new DecompressionStream('gzip');
        const writer = ds.writable.getWriter();
        const writePromise = writer.write(compressedBytes).then(() => writer.close());
        const [decompressedBytes] = await Promise.all([
            readStreamToBytes(ds.readable),
            writePromise
        ]);
        return JSON.parse(decoder.decode(decompressedBytes));
    }

    if (encoded.startsWith(RAW_PREFIX)) {
        return JSON.parse(encoded.slice(RAW_PREFIX.length));
    }

    return JSON.parse(encoded);
}

export async function computePayloadFingerprint(payload) {
    const json = typeof payload === 'string' ? payload : JSON.stringify(payload);
    if (typeof crypto !== 'undefined' && crypto.subtle?.digest) {
        const digest = await crypto.subtle.digest('SHA-256', encoder.encode(json));
        const bytes = new Uint8Array(digest);
        let hex = '';
        for (let i = 0; i < 8; i++) {
            hex += bytes[i].toString(16).padStart(2, '0');
        }
        return hex;
    }
    // Lightweight deterministic fallback if WebCrypto is unavailable.
    let hash = 2166136261;
    for (let i = 0; i < json.length; i++) {
        hash ^= json.charCodeAt(i);
        hash = Math.imul(hash, 16777619);
    }
    return (hash >>> 0).toString(16).padStart(8, '0');
}
