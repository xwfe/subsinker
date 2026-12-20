export const PASSKEY_STORAGE_KEY = 'subsinker:auth:passkeys:v1';
const LEGACY_PASSKEY_STORAGE_KEY = 'xuker:auth:passkeys:v1';
const MAX_PASSKEYS = 10;
const PASSKEY_CACHE_TTL_MS = 30 * 1000;

const encoder = new TextEncoder();
const decoder = new TextDecoder();

let cachedStoreEntry = null;

export function resetPasskeyCacheForTest() {
    cachedStoreEntry = null;
}

export function bytesToBase64Url(bytes) {
    const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    let binary = '';
    for (let i = 0; i < u8.length; i++) {
        binary += String.fromCharCode(u8[i]);
    }
    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function base64UrlToBytes(b64url) {
    if (typeof b64url !== 'string' || !b64url.trim()) return null;
    const cleaned = b64url.trim().replace(/-/g, '+').replace(/_/g, '/');
    if (!/^[A-Za-z0-9+/]*={0,2}$/.test(cleaned) || cleaned.length % 4 === 1) {
        return null;
    }
    const padded = cleaned + '='.repeat((4 - (cleaned.length % 4)) % 4);
    try {
        const bin = atob(padded);
        const out = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) {
            out[i] = bin.charCodeAt(i);
        }
        return out;
    } catch {
        return null;
    }
}

function constantTimeEqual(a, b) {
    if (!(a instanceof Uint8Array) || !(b instanceof Uint8Array) || a.length !== b.length) {
        return false;
    }
    let diff = 0;
    for (let i = 0; i < a.length; i++) {
        diff |= a[i] ^ b[i];
    }
    return diff === 0;
}

/**
 * Minimal deterministic CBOR reader sufficient for WebAuthn `attestationObject` & COSE_Key maps.
 */
function decodeCborItem(bytes, offset = 0) {
    if (offset >= bytes.length) throw new Error('CBOR unexpected EOF');
    const initial = bytes[offset++];
    const major = initial >> 5;
    const info = initial & 0x1f;

    const readLength = () => {
        if (info < 24) return info;
        if (info === 24) {
            if (offset + 1 > bytes.length) throw new Error('CBOR uint8 EOF');
            return bytes[offset++];
        }
        if (info === 25) {
            if (offset + 2 > bytes.length) throw new Error('CBOR uint16 EOF');
            const val = (bytes[offset] << 8) | bytes[offset + 1];
            offset += 2;
            return val;
        }
        if (info === 26) {
            if (offset + 4 > bytes.length) throw new Error('CBOR uint32 EOF');
            const val = ((bytes[offset] << 24) >>> 0) + ((bytes[offset + 1] << 16) | (bytes[offset + 2] << 8) | bytes[offset + 3]);
            offset += 4;
            return val;
        }
        throw new Error('Unsupported CBOR integer width');
    };

    if (major === 0) {
        return { value: readLength(), nextOffset: offset };
    }
    if (major === 1) {
        return { value: -1 - readLength(), nextOffset: offset };
    }
    if (major === 2) {
        const len = readLength();
        if (offset + len > bytes.length) throw new Error('CBOR bytes EOF');
        const slice = bytes.slice(offset, offset + len);
        return { value: slice, nextOffset: offset + len };
    }
    if (major === 3) {
        const len = readLength();
        if (offset + len > bytes.length) throw new Error('CBOR text EOF');
        const str = decoder.decode(bytes.subarray(offset, offset + len));
        return { value: str, nextOffset: offset + len };
    }
    if (major === 4) {
        const len = readLength();
        const arr = [];
        for (let i = 0; i < len; i++) {
            const sub = decodeCborItem(bytes, offset);
            arr.push(sub.value);
            offset = sub.nextOffset;
        }
        return { value: arr, nextOffset: offset };
    }
    if (major === 5) {
        const len = readLength();
        const map = new Map();
        for (let i = 0; i < len; i++) {
            const k = decodeCborItem(bytes, offset);
            const v = decodeCborItem(bytes, k.nextOffset);
            map.set(k.value, v.value);
            offset = v.nextOffset;
        }
        return { value: map, nextOffset: offset };
    }
    if (major === 7) {
        if (info === 20) return { value: false, nextOffset: offset };
        if (info === 21) return { value: true, nextOffset: offset };
        if (info === 22 || info === 23) return { value: null, nextOffset: offset };
    }
    throw new Error('Unsupported CBOR major type');
}

function parseAttestationObjectFallback(attestationBytes) {
    const { value: attMap } = decodeCborItem(attestationBytes, 0);
    if (!(attMap instanceof Map)) {
        throw new Error('Invalid attestationObject CBOR');
    }
    const authData = attMap.get('authData');
    if (!(authData instanceof Uint8Array) || authData.length < 55) {
        throw new Error('attestationObject missing attested authData');
    }
    const flags = authData[32];
    if ((flags & 0x40) === 0) {
        throw new Error('Authenticator data missing attested credential flag');
    }
    const credIdLen = (authData[53] << 8) | authData[54];
    const credIdEnd = 55 + credIdLen;
    if (credIdEnd >= authData.length) {
        throw new Error('Invalid attested credentialId length');
    }
    const credentialIdBytes = authData.slice(55, credIdEnd);
    const { value: coseMap } = decodeCborItem(authData, credIdEnd);
    if (!(coseMap instanceof Map)) {
        throw new Error('Invalid COSE public key');
    }

    const kty = coseMap.get(1);
    const alg = coseMap.get(3);
    const crv = coseMap.get(-1);
    const xBytes = coseMap.get(-2);
    const yBytes = coseMap.get(-3);

    if (kty === 2 && (alg === -7 || alg === undefined) && crv === 1
        && xBytes instanceof Uint8Array && yBytes instanceof Uint8Array
        && xBytes.length === 32 && yBytes.length === 32) {
        return {
            authData,
            credentialId: bytesToBase64Url(credentialIdBytes),
            alg: -7,
            jwk: {
                kty: 'EC',
                crv: 'P-256',
                x: bytesToBase64Url(xBytes),
                y: bytesToBase64Url(yBytes),
                ext: true
            }
        };
    }

    if (kty === 1 && (alg === -8 || alg === undefined) && crv === 6
        && xBytes instanceof Uint8Array && xBytes.length === 32) {
        return {
            authData,
            credentialId: bytesToBase64Url(credentialIdBytes),
            alg: -8,
            jwk: {
                kty: 'OKP',
                crv: 'Ed25519',
                x: bytesToBase64Url(xBytes),
                ext: true
            }
        };
    }

    throw new Error('不支持的通行密钥公钥算法（仅支持 ES256 / Ed25519）');
}

/**
 * Convert ASN.1 DER ECDSA signature (`SEQUENCE { INTEGER r, INTEGER s }`)
 * into 64-byte fixed-width IEEE P1363 (`r_32 || s_32`) for WebCrypto `ECDSA` P-256 verification.
 */
export function ecdsaDerToP1363(derBytes) {
    if (!(derBytes instanceof Uint8Array) || derBytes.length < 8) return null;
    if (derBytes[0] !== 0x30) {
        return derBytes.length === 64 ? derBytes : null;
    }
    let pos = 1;
    let seqLen = derBytes[pos++];
    if (seqLen & 0x80) {
        const nBytes = seqLen & 0x7f;
        if (nBytes !== 1 || pos >= derBytes.length) return null;
        seqLen = derBytes[pos++];
    }
    if (pos + seqLen !== derBytes.length) return null;

    const readInt32 = () => {
        if (pos + 2 > derBytes.length || derBytes[pos++] !== 0x02) return null;
        const len = derBytes[pos++];
        if (len < 1 || len > 33 || pos + len > derBytes.length) return null;
        let slice = derBytes.subarray(pos, pos + len);
        pos += len;
        while (slice.length > 32 && slice[0] === 0x00) {
            slice = slice.subarray(1);
        }
        if (slice.length > 32) return null;
        const out = new Uint8Array(32);
        out.set(slice, 32 - slice.length);
        return out;
    };

    const r = readInt32();
    const s = readInt32();
    if (!r || !s || pos !== derBytes.length) return null;
    const p1363 = new Uint8Array(64);
    p1363.set(r, 0);
    p1363.set(s, 32);
    return p1363;
}

function getKeyImportParams(alg) {
    if (alg === -7) {
        return {
            importAlg: { name: 'ECDSA', namedCurve: 'P-256' },
            verifyAlg: { name: 'ECDSA', hash: 'SHA-256' }
        };
    }
    if (alg === -8) {
        return {
            importAlg: { name: 'Ed25519' },
            verifyAlg: { name: 'Ed25519' }
        };
    }
    if (alg === -257) {
        return {
            importAlg: { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
            verifyAlg: { name: 'RSASSA-PKCS1-v1_5' }
        };
    }
    return null;
}

async function importStoredCredentialKey(cred) {
    const params = getKeyImportParams(Number(cred?.alg));
    if (!params) throw new Error('Unsupported credential algorithm');
    if (cred.publicKeySpki) {
        const spkiBytes = base64UrlToBytes(cred.publicKeySpki);
        if (!spkiBytes) throw new Error('Corrupted SPKI public key');
        return {
            cryptoKey: await crypto.subtle.importKey('spki', spkiBytes, params.importAlg, false, ['verify']),
            verifyAlg: params.verifyAlg
        };
    }
    if (cred.jwk && typeof cred.jwk === 'object') {
        return {
            cryptoKey: await crypto.subtle.importKey('jwk', cred.jwk, params.importAlg, false, ['verify']),
            verifyAlg: params.verifyAlg
        };
    }
    throw new Error('Credential has no usable public key');
}

export function resolveRpIdAndOrigin(requestUrl) {
    const parsed = new URL(requestUrl);
    return {
        rpId: parsed.hostname,
        origin: parsed.origin
    };
}

export async function readPasskeyStore(kv) {
    if (!kv) return [];
    const now = Date.now();
    if (cachedStoreEntry && cachedStoreEntry.kvRef === kv && (now - cachedStoreEntry.ts) <= PASSKEY_CACHE_TTL_MS) {
        return cachedStoreEntry.credentials;
    }
    const raw = (await kv.get(PASSKEY_STORAGE_KEY)) || (await kv.get(LEGACY_PASSKEY_STORAGE_KEY));
    let credentials = [];
    if (raw) {
        try {
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed?.credentials)) {
                credentials = parsed.credentials.filter(c => c && typeof c.id === 'string' && c.id);
            }
        } catch {
            credentials = [];
        }
    }
    cachedStoreEntry = { kvRef: kv, ts: now, credentials };
    return credentials;
}

async function writePasskeyStore(kv, credentials) {
    const normalized = Array.isArray(credentials) ? credentials.slice(0, MAX_PASSKEYS) : [];
    await kv.put(PASSKEY_STORAGE_KEY, JSON.stringify({
        version: 1,
        updatedAt: Date.now(),
        credentials: normalized
    }));
    cachedStoreEntry = { kvRef: kv, ts: Date.now(), credentials: normalized };
    return normalized;
}

export async function listPasskeysSafe(kv) {
    const creds = await readPasskeyStore(kv);
    return creds.map(c => ({
        id: c.id,
        name: c.name || '通行密钥',
        alg: c.alg,
        createdAt: c.createdAt || 0,
        transports: Array.isArray(c.transports) ? c.transports : []
    }));
}

async function verifyWebAuthnEnvelope({
    clientDataJSONB64,
    authenticatorDataB64,
    expectedType,
    expectedChallenge,
    expectedOrigin,
    expectedRpId,
    requireUserVerification = false
}) {
    const clientDataBytes = base64UrlToBytes(clientDataJSONB64);
    const authDataBytes = base64UrlToBytes(authenticatorDataB64);
    if (!clientDataBytes || !authDataBytes || authDataBytes.length < 37) {
        throw new Error('通行密钥认证数据结构无效。');
    }

    let clientData;
    try {
        clientData = JSON.parse(decoder.decode(clientDataBytes));
    } catch {
        throw new Error('clientDataJSON 解析失败。');
    }

    if (clientData?.type !== expectedType) {
        throw new Error('WebAuthn 操作类型不匹配。');
    }
    const gotChallenge = base64UrlToBytes(clientData?.challenge || '');
    const wantChallenge = base64UrlToBytes(expectedChallenge || '');
    if (!gotChallenge || !wantChallenge || !constantTimeEqual(gotChallenge, wantChallenge)) {
        throw new Error('通行密钥挑战令牌不匹配或已失效。');
    }
    if (clientData?.origin !== expectedOrigin) {
        throw new Error('通行密钥来源域名 (Origin) 不匹配。');
    }

    const expectedRpHash = new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(expectedRpId)));
    const actualRpHash = authDataBytes.subarray(0, 32);
    if (!constantTimeEqual(actualRpHash, expectedRpHash)) {
        throw new Error('通行密钥绑定域名 (RP ID) 不匹配。');
    }

    const flags = authDataBytes[32];
    const userPresent = (flags & 0x01) !== 0;
    const userVerified = (flags & 0x04) !== 0;
    if (!userPresent) {
        throw new Error('未检测到用户在场确认 (UP flag)。');
    }
    if (requireUserVerification && !userVerified) {
        throw new Error('未完成生物识别或设备 PIN 验证 (UV flag)。');
    }

    return { clientDataBytes, authDataBytes };
}

/**
 * Verify and register a new Passkey into KV (`1` KV write only at bind time).
 */
export async function verifyAndSavePasskeyRegistration(kv, {
    payload,
    expectedChallenge,
    expectedOrigin,
    expectedRpId
}) {
    if (!kv) {
        throw new Error('当前环境未绑定 KV 存储，无法持久化通行密钥。');
    }
    const existing = await readPasskeyStore(kv);
    if (existing.length >= MAX_PASSKEYS) {
        throw new Error(`已达到通行密钥绑定上限（最多 ${MAX_PASSKEYS} 个），请先移除旧设备。`);
    }

    const rawId = typeof payload?.id === 'string' ? payload.id.trim() : '';
    const idBytes = base64UrlToBytes(rawId);
    if (!rawId || !idBytes || idBytes.length < 8 || idBytes.length > 256) {
        throw new Error('通行密钥凭据 ID 格式无效。');
    }
    if (existing.some(c => c.id === rawId)) {
        throw new Error('该设备的通行密钥已绑定，无需重复添加。');
    }

    const resp = payload?.response || {};
    let authDataB64 = typeof resp.authenticatorData === 'string' ? resp.authenticatorData : '';
    let alg = Number(resp.publicKeyAlgorithm);
    let publicKeySpki = typeof resp.publicKey === 'string' ? resp.publicKey.trim() : '';
    let jwk = null;

    if (!publicKeySpki || !getKeyImportParams(alg) || !authDataB64) {
        const attBytes = base64UrlToBytes(resp.attestationObject || '');
        if (!attBytes) {
            throw new Error('浏览器未返回公钥数据（请使用支持 WebAuthn Level 2 的现代浏览器）。');
        }
        const parsedFallback = parseAttestationObjectFallback(attBytes);
        if (parsedFallback.credentialId !== rawId) {
            throw new Error('凭据 ID 与证明对象不一致。');
        }
        authDataB64 = bytesToBase64Url(parsedFallback.authData);
        alg = parsedFallback.alg;
        jwk = parsedFallback.jwk;
        publicKeySpki = '';
    }

    await verifyWebAuthnEnvelope({
        clientDataJSONB64: resp.clientDataJSON,
        authenticatorDataB64: authDataB64,
        expectedType: 'webauthn.create',
        expectedChallenge,
        expectedOrigin,
        expectedRpId
    });

    const deviceName = typeof payload?.name === 'string' && payload.name.trim()
        ? payload.name.trim().slice(0, 48)
        : `通行密钥 #${existing.length + 1}`;
    const transports = Array.isArray(resp.transports)
        ? resp.transports.filter(t => typeof t === 'string').slice(0, 6)
        : [];

    const record = {
        id: rawId,
        name: deviceName,
        alg,
        ...(publicKeySpki ? { publicKeySpki } : {}),
        ...(jwk ? { jwk } : {}),
        transports,
        createdAt: Date.now()
    };

    // Validate that WebCrypto can import the public key before writing to KV
    await importStoredCredentialKey(record);

    const updated = await writePasskeyStore(kv, [...existing, record]);
    return {
        credential: {
            id: record.id,
            name: record.name,
            alg: record.alg,
            createdAt: record.createdAt,
            transports: record.transports
        },
        total: updated.length
    };
}

/**
 * Verify a Passkey login assertion with ZERO KV `put` writes (preserving Cloudflare Free Tier KV quota).
 */
export async function verifyPasskeyAssertion(kv, {
    payload,
    expectedChallenge,
    expectedOrigin,
    expectedRpId
}) {
    if (!kv) {
        throw new Error('未绑定 KV 存储，通行密钥不可用。');
    }
    const rawId = typeof payload?.id === 'string' ? payload.id.trim() : '';
    if (!rawId) {
        throw new Error('未提供通行密钥凭据 ID。');
    }
    const credentials = await readPasskeyStore(kv);
    const matched = credentials.find(c => c.id === rawId);
    if (!matched) {
        throw new Error('未找到匹配的已绑定通行密钥，请先使用密码登录后在顶部导航栏绑定。');
    }

    const resp = payload?.response || {};
    const { clientDataBytes, authDataBytes } = await verifyWebAuthnEnvelope({
        clientDataJSONB64: resp.clientDataJSON,
        authenticatorDataB64: resp.authenticatorData,
        expectedType: 'webauthn.get',
        expectedChallenge,
        expectedOrigin,
        expectedRpId
    });

    const rawSig = base64UrlToBytes(resp.signature || '');
    if (!rawSig || rawSig.length < 8) {
        throw new Error('通行密钥数字签名缺失或格式异常。');
    }

    const sigToVerify = Number(matched.alg) === -7 ? ecdsaDerToP1363(rawSig) : rawSig;
    if (!sigToVerify) {
        throw new Error('ECDSA 签名解码失败。');
    }

    const clientDataHash = new Uint8Array(await crypto.subtle.digest('SHA-256', clientDataBytes));
    const signedPayload = new Uint8Array(authDataBytes.length + clientDataHash.length);
    signedPayload.set(authDataBytes, 0);
    signedPayload.set(clientDataHash, authDataBytes.length);

    const { cryptoKey, verifyAlg } = await importStoredCredentialKey(matched);
    const verified = await crypto.subtle.verify(verifyAlg, cryptoKey, sigToVerify, signedPayload);
    if (!verified) {
        throw new Error('通行密钥签名校验未通过。');
    }

    return {
        ok: true,
        credentialId: matched.id,
        name: matched.name
    };
}

export async function deletePasskeyById(kv, credentialId) {
    if (!kv) {
        throw new Error('未绑定 KV 存储。');
    }
    const existing = await readPasskeyStore(kv);
    const filtered = existing.filter(c => c.id !== credentialId);
    if (filtered.length === existing.length) {
        return { deleted: false, remaining: existing.length };
    }
    await writePasskeyStore(kv, filtered);
    return { deleted: true, remaining: filtered.length };
}
