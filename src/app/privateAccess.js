import { Hono } from 'hono';
import { LoginPage } from '../components/LoginPage.jsx';
import { resolveLanguage } from '../i18n/index.js';
import {
    bytesToBase64Url,
    deletePasskeyById,
    listPasskeysSafe,
    readPasskeyStore,
    resetPasskeyCacheForTest,
    resolveRpIdAndOrigin,
    verifyAndSavePasskeyRegistration,
    verifyPasskeyAssertion
} from '../services/passkeyAuthService.js';

export const SESSION_COOKIE_NAME = 'subsinker_session';
const REMEMBER_MAX_AGE_SECONDS = 30 * 24 * 60 * 60; // 30 days
const TRANSIENT_SESSION_SECONDS = 24 * 60 * 60; // 24 hours ceiling when "remember" is unchecked
const CHALLENGE_TTL_SECONDS = 5 * 60; // 5 minutes per captcha challenge

const LOGIN_MAX_BODY_BYTES = 8 * 1024; // 8 KiB cap on /auth/login
const PASSKEY_MAX_BODY_BYTES = 32 * 1024; // 32 KiB cap on /auth/passkey/*
const ADMIN_POST_MAX_BODY_BYTES = 2 * 1024 * 1024; // 2 MiB cap on write/preview endpoints

const FAIL_WINDOW_MS = 10 * 60 * 1000; // 10-minute sliding window
const LOCKOUT_DURATION_MS = 15 * 60 * 1000; // 15-minute cooldown after 5 failures
const MAX_FAILURES_BEFORE_LOCK = 5;
const CHALLENGE_RATE_WINDOW_MS = 60 * 1000;
const MAX_CHALLENGES_PER_MIN = 30;
const MAX_TRACKED_IPS = 2048;
const MAX_USED_NONCES = 4096;

const BASE_POW_DIFFICULTY = 12; // ~4096 hashes (~10-25ms in browser WebCrypto)
const ELEVATED_POW_DIFFICULTY = 15; // ~32768 hashes when IP has recent failures

const encoder = new TextEncoder();

// Bounded in-memory anti-brute-force & anti-replay stores (per isolate, zero KV quota cost)
const ipSecurityState = new Map();
const usedChallengeNonces = new Map();

export function resetAuthSecurityStateForTest() {
    ipSecurityState.clear();
    usedChallengeNonces.clear();
    resetPasskeyCacheForTest();
}

function pruneMapBySize(map, maxEntries, isExpiredFn) {
    const now = Date.now();
    for (const [k, v] of map) {
        if (isExpiredFn(v, now)) map.delete(k);
    }
    while (map.size > maxEntries) {
        const oldestKey = map.keys().next().value;
        if (oldestKey === undefined) break;
        map.delete(oldestKey);
    }
}

function getClientIp(c) {
    const cfIp = c.req.header('CF-Connecting-IP');
    if (cfIp && cfIp.trim()) return cfIp.trim();
    const xff = c.req.header('X-Forwarded-For');
    if (xff && xff.trim()) return xff.split(',')[0].trim();
    return 'local';
}

function getIpRecord(ip) {
    const now = Date.now();
    pruneMapBySize(
        ipSecurityState,
        MAX_TRACKED_IPS,
        (rec, t) => rec.lockedUntil <= t && (t - rec.lastFailAt > FAIL_WINDOW_MS) && (t - rec.challengeWindowStart > CHALLENGE_RATE_WINDOW_MS)
    );
    let rec = ipSecurityState.get(ip);
    if (!rec) {
        rec = {
            failCount: 0,
            firstFailAt: 0,
            lastFailAt: 0,
            lockedUntil: 0,
            challengeCount: 0,
            challengeWindowStart: now
        };
        ipSecurityState.set(ip, rec);
    }
    if (rec.failCount > 0 && now - rec.lastFailAt > FAIL_WINDOW_MS && rec.lockedUntil <= now) {
        rec.failCount = 0;
        rec.firstFailAt = 0;
    }
    return rec;
}

function getLockoutRemainingSeconds(ip) {
    const rec = ipSecurityState.get(ip);
    if (!rec) return 0;
    const now = Date.now();
    if (rec.lockedUntil > now) {
        return Math.ceil((rec.lockedUntil - now) / 1000);
    }
    return 0;
}

function recordAuthFailure(ip) {
    const now = Date.now();
    const rec = getIpRecord(ip);
    if (rec.failCount === 0 || now - rec.firstFailAt > FAIL_WINDOW_MS) {
        rec.failCount = 1;
        rec.firstFailAt = now;
    } else {
        rec.failCount += 1;
    }
    rec.lastFailAt = now;
    if (rec.failCount >= MAX_FAILURES_BEFORE_LOCK) {
        rec.lockedUntil = now + LOCKOUT_DURATION_MS;
    }
    return rec;
}

function clearAuthFailures(ip) {
    ipSecurityState.delete(ip);
}

function consumeChallengeQuota(ip) {
    const now = Date.now();
    const rec = getIpRecord(ip);
    if (now - rec.challengeWindowStart > CHALLENGE_RATE_WINDOW_MS) {
        rec.challengeWindowStart = now;
        rec.challengeCount = 0;
    }
    rec.challengeCount += 1;
    return rec.challengeCount <= MAX_CHALLENGES_PER_MIN;
}

function burnChallengeNonce(nonce, expiresAtSec) {
    pruneMapBySize(usedChallengeNonces, MAX_USED_NONCES, (expMs, t) => expMs <= t);
    if (usedChallengeNonces.has(nonce)) {
        return false;
    }
    usedChallengeNonces.set(nonce, expiresAtSec * 1000);
    return true;
}

function constantTimeEqualBytes(a, b) {
    if (!(a instanceof Uint8Array) || !(b instanceof Uint8Array) || a.length !== b.length) {
        return false;
    }
    let diff = 0;
    for (let i = 0; i < a.length; i++) {
        diff |= a[i] ^ b[i];
    }
    return diff === 0;
}

function bytesToHex(bytes) {
    let out = '';
    for (let i = 0; i < bytes.length; i++) {
        out += bytes[i].toString(16).padStart(2, '0');
    }
    return out;
}

function hexToBytes(hex) {
    if (typeof hex !== 'string' || hex.length % 2 !== 0 || !/^[0-9a-f]+$/i.test(hex)) {
        return null;
    }
    const out = new Uint8Array(hex.length / 2);
    for (let i = 0; i < out.length; i++) {
        out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
    }
    return out;
}

function randomHex(byteLength = 12) {
    const buf = new Uint8Array(byteLength);
    crypto.getRandomValues(buf);
    return bytesToHex(buf);
}

function randomInt(maxExclusive) {
    const buf = new Uint32Array(1);
    crypto.getRandomValues(buf);
    return buf[0] % maxExclusive;
}

function hasLeadingZeroBits(hashBytes, difficultyBits) {
    const fullBytes = Math.floor(difficultyBits / 8);
    const remBits = difficultyBits % 8;
    for (let i = 0; i < fullBytes; i++) {
        if (hashBytes[i] !== 0) return false;
    }
    if (remBits > 0) {
        const mask = 0xff << (8 - remBits) & 0xff;
        if ((hashBytes[fullBytes] & mask) !== 0) return false;
    }
    return true;
}

export async function verifyProofOfWork(challengeToken, powNonce, difficultyBits) {
    if (typeof powNonce !== 'string' || !powNonce || powNonce.length > 64) return false;
    const digest = await crypto.subtle.digest(
        'SHA-256',
        encoder.encode(`${challengeToken}:${powNonce}`)
    );
    return hasLeadingZeroBits(new Uint8Array(digest), difficultyBits);
}

// Pure vector polyline strokes on a [0..10] x [0..14] grid (zero <text> tags in SVG so bots cannot scrape DOM text)
const VECTOR_GLYPHS = {
    '0': [[[2, 1], [8, 1], [9, 4], [9, 10], [8, 13], [2, 13], [1, 10], [1, 4], [2, 1]]],
    '1': [[[3, 3.5], [5.5, 1], [5.5, 13]], [[2.5, 13], [8.5, 13]]],
    '2': [[[1.5, 3.5], [3, 1], [7.5, 1], [9, 3.5], [8.5, 6], [1.5, 13], [9, 13]]],
    '3': [[[1.5, 2.5], [3.5, 1], [7.5, 1], [9, 3.5], [7, 6.8], [3.5, 6.8]], [[7, 6.8], [9, 9.8], [7.5, 13], [3, 13], [1.5, 11.5]]],
    '4': [[[7, 13], [7, 1], [1, 9.5], [9.5, 9.5]]],
    '5': [[[8.5, 1], [2, 1], [1.8, 6.5], [7.5, 6.2], [9, 9], [7.8, 13], [2.5, 13], [1.2, 11.2]]],
    '6': [[[8, 2], [5.5, 1], [2.2, 2.5], [1.2, 7], [1.8, 11.8], [4.8, 13], [8, 12], [9, 9.2], [7.5, 6.8], [2, 7.2]]],
    '7': [[[1.2, 1.2], [9, 1.2], [4, 13]]],
    '8': [[[5, 6.8], [2, 5.2], [2, 2], [5, 1], [8, 2], [8, 5.2], [5, 6.8], [1.5, 9], [1.8, 12], [5, 13], [8.2, 12], [8.5, 9], [5, 6.8]]],
    '9': [[[8.5, 6.5], [3, 7], [1.2, 4.5], [2.5, 1.5], [6, 1], [8.5, 2.8], [8.8, 8], [7, 12.2], [3.5, 13], [1.8, 12]]],
    '+': [[[5, 3], [5, 11]], [[1.5, 7], [8.5, 7]]],
    '-': [[[2, 7], [8, 7]]],
    '×': [[[2, 3.5], [8, 10.5]], [[8, 3.5], [2, 10.5]]],
    '=': [[[1.8, 5.2], [8.2, 5.2]], [[1.8, 8.8], [8.2, 8.8]]],
    '?': [[[2, 3.2], [3.8, 1.2], [7.2, 1.2], [8.8, 3.5], [7.8, 6], [5, 7.8], [5, 9.8]], [[5, 12.2], [5, 13]]]
};

function renderArithmeticCaptchaSvg(expressionText) {
    const width = 164;
    const height = 44;
    const chars = Array.from(expressionText).filter(ch => ch !== ' ');
    const jitter = (range) => ((randomInt(1000) / 500) - 1) * range;

    const paths = [];
    const palette = ['#0284c7', '#0f172a', '#0369a1', '#1e293b', '#0c4a6e'];

    // Background decoy interference curves
    for (let i = 0; i < 5; i++) {
        const y1 = 6 + randomInt(32);
        const y2 = 6 + randomInt(32);
        const cx = 30 + randomInt(104);
        const cy = 4 + randomInt(36);
        paths.push(
            `<path d="M 4 ${y1} Q ${cx} ${cy} ${width - 4} ${y2}" fill="none" stroke="#94a3b8" stroke-opacity="0.32" stroke-width="1.1"/>`
        );
    }

    // Noise dots
    for (let i = 0; i < 16; i++) {
        const nx = 6 + randomInt(width - 12);
        const ny = 5 + randomInt(height - 10);
        paths.push(`<circle cx="${nx}" cy="${ny}" r="1" fill="#64748b" fill-opacity="0.35"/>`);
    }

    const spacing = Math.floor((width - 22) / Math.max(chars.length, 1));
    chars.forEach((ch, idx) => {
        const strokes = VECTOR_GLYPHS[ch];
        if (!strokes) return;
        const baseX = 11 + idx * spacing + jitter(1.6);
        const baseY = 9 + jitter(2.2);
        const angleRad = (jitter(11) * Math.PI) / 180;
        const cosA = Math.cos(angleRad);
        const sinA = Math.sin(angleRad);
        const scale = 1.65 + jitter(0.12);
        const color = palette[(idx + randomInt(palette.length)) % palette.length];

        for (const poly of strokes) {
            const cmds = poly.map(([gx, gy], pIdx) => {
                const cx = gx - 5;
                const cy = gy - 7;
                const rx = (cx * cosA - cy * sinA) * scale + baseX + 8 + jitter(0.75);
                const ry = (cx * sinA + cy * cosA) * scale + baseY + 13 + jitter(0.75);
                return `${pIdx === 0 ? 'M' : 'L'}${rx.toFixed(1)},${ry.toFixed(1)}`;
            });
            paths.push(
                `<path d="${cmds.join(' ')}" fill="none" stroke="${color}" stroke-width="2.15" stroke-linecap="round" stroke-linejoin="round"/>`
            );
        }
    });

    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-label="安全算术验证码"><rect width="100%" height="100%" rx="8" fill="#f1f5f9"/>${paths.join('')}</svg>`;
}

function generateArithmeticQuestion() {
    const mode = randomInt(3);
    if (mode === 0) {
        const a = 11 + randomInt(28);
        const b = 4 + randomInt(19);
        return { expression: `${a}+${b}=?`, answer: String(a + b) };
    }
    if (mode === 1) {
        const a = 22 + randomInt(30);
        const b = 5 + randomInt(16);
        return { expression: `${a}-${b}=?`, answer: String(a - b) };
    }
    const a = 3 + randomInt(7);
    const b = 3 + randomInt(7);
    return { expression: `${a}×${b}=?`, answer: String(a * b) };
}

async function verifyAdminCredentials(username, password, config) {
    if (typeof username !== 'string' || typeof password !== 'string' || !config.adminPassword) {
        return false;
    }
    const [actualHash, expectedHash] = await Promise.all([
        crypto.subtle.digest('SHA-256', encoder.encode(`${username}\u0000${password}`)),
        crypto.subtle.digest('SHA-256', encoder.encode(`${config.adminUsername}\u0000${config.adminPassword}`))
    ]);
    return constantTimeEqualBytes(new Uint8Array(actualHash), new Uint8Array(expectedHash));
}

async function getHmacKey(config, purpose) {
    const secretBytes = encoder.encode(`subsinker-${purpose}-v1:${config.adminUsername}:${config.adminPassword}`);
    return crypto.subtle.importKey(
        'raw',
        secretBytes,
        { name: 'HMAC', hash: 'SHA-256' },
        false,
        ['sign']
    );
}

export async function issueSignedChallenge(config, {
    clientIp = 'local',
    answer,
    difficulty = BASE_POW_DIFFICULTY,
    ttlSeconds = CHALLENGE_TTL_SECONDS
} = {}) {
    const expiresAt = Math.floor(Date.now() / 1000) + ttlSeconds;
    const nonce = randomHex(12);
    const powSalt = randomHex(8);
    const normalizedAnswer = String(answer).trim();
    const key = await getHmacKey(config, 'challenge');
    const mac = await crypto.subtle.sign(
        'HMAC',
        key,
        encoder.encode(`challenge:${clientIp}:${expiresAt}:${nonce}:${powSalt}:${difficulty}:${normalizedAnswer}`)
    );
    const challengeToken = `${expiresAt}.${nonce}.${powSalt}.${difficulty}.${bytesToHex(new Uint8Array(mac))}`;
    return { challengeToken, powSalt, powDifficulty: difficulty, expiresAt };
}

async function verifyLoginChallenge({ challengeToken, captchaAnswer, powNonce, clientIp, config }) {
    if (typeof challengeToken !== 'string' || typeof captchaAnswer !== 'string') {
        return { ok: false, message: '请填写图形验证码。' };
    }
    const trimmedAnswer = captchaAnswer.trim();
    if (!trimmedAnswer || trimmedAnswer.length > 16) {
        return { ok: false, message: '请填写图形验证码计算结果。' };
    }

    const parts = challengeToken.split('.');
    if (parts.length !== 5) {
        return { ok: false, message: '安全验证令牌无效，请刷新验证码后重试。' };
    }
    const [expStr, nonce, powSalt, diffStr, macHex] = parts;
    const expiresAt = Number(expStr);
    const difficulty = Number(diffStr);
    const nowSec = Math.floor(Date.now() / 1000);

    if (!Number.isInteger(expiresAt) || expiresAt <= nowSec) {
        return { ok: false, message: '验证码已过期，请重新获取。' };
    }
    if (!/^[0-9a-f]{24}$/.test(nonce) || !/^[0-9a-f]{16}$/.test(powSalt)
        || !Number.isInteger(difficulty) || difficulty < 8 || difficulty > 24) {
        return { ok: false, message: '安全验证参数异常，请刷新重试。' };
    }

    // Burn challenge nonce immediately on first attempt to block replay brute-forcing!
    if (!burnChallengeNonce(nonce, expiresAt)) {
        return { ok: false, message: '该验证码已被使用，请使用新验证码重试。' };
    }

    const providedMac = hexToBytes(macHex);
    if (!providedMac || providedMac.length !== 32) {
        return { ok: false, message: '验证码签名无效。' };
    }

    const powOk = await verifyProofOfWork(challengeToken, powNonce, difficulty);
    if (!powOk) {
        return { ok: false, message: '浏览器安全算力校验未完成，请稍候重试。' };
    }

    const key = await getHmacKey(config, 'challenge');
    const expectedMac = await crypto.subtle.sign(
        'HMAC',
        key,
        encoder.encode(`challenge:${clientIp}:${expiresAt}:${nonce}:${powSalt}:${difficulty}:${trimmedAnswer}`)
    );
    const answerMatches = constantTimeEqualBytes(providedMac, new Uint8Array(expectedMac));
    if (!answerMatches) {
        return { ok: false, message: '验证码计算结果不正确，请重试。' };
    }

    return { ok: true };
}

async function verifyTurnstileToken(token, clientIp, secretKey) {
    if (!secretKey) return true;
    if (!token || typeof token !== 'string') return false;
    try {
        const endpoint = ['https:', '', 'challenges.cloudflare.com', 'turnstile', 'v0', 'siteverify'].join('/');
        const res = await fetch(endpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                secret: secretKey,
                response: token,
                remoteip: clientIp !== 'local' ? clientIp : undefined
            }),
            signal: AbortSignal.timeout(6000)
        });
        if (!res.ok) return false;
        const data = await res.json();
        return data?.success === true;
    } catch {
        return false;
    }
}

async function signSessionToken(config, ttlSeconds) {
    const expiresAt = Math.floor(Date.now() / 1000) + ttlSeconds;
    const key = await getHmacKey(config, 'session');
    const mac = await crypto.subtle.sign(
        'HMAC',
        key,
        encoder.encode(`session:${config.adminUsername}:${expiresAt}`)
    );
    return `${expiresAt}.${bytesToHex(new Uint8Array(mac))}`;
}

function parseCookieValue(cookieHeader, targetName) {
    if (!cookieHeader || typeof cookieHeader !== 'string') return '';
    const parts = cookieHeader.split(';');
    for (const part of parts) {
        const eq = part.indexOf('=');
        if (eq <= 0) continue;
        const name = part.slice(0, eq).trim();
        if (name === targetName) {
            return part.slice(eq + 1).trim();
        }
    }
    return '';
}

async function verifySessionCookie(cookieHeader, config) {
    const token = parseCookieValue(cookieHeader, SESSION_COOKIE_NAME);
    if (!token) return false;
    const match = token.match(/^(\d{10,12})\.([0-9a-f]{64})$/);
    if (!match) return false;

    const expiresAt = Number(match[1]);
    const nowSec = Math.floor(Date.now() / 1000);
    if (!Number.isFinite(expiresAt) || expiresAt <= nowSec) {
        return false;
    }

    const providedMac = hexToBytes(match[2]);
    if (!providedMac) return false;

    const key = await getHmacKey(config, 'session');
    const expectedMac = await crypto.subtle.sign(
        'HMAC',
        key,
        encoder.encode(`session:${config.adminUsername}:${expiresAt}`)
    );
    return constantTimeEqualBytes(providedMac, new Uint8Array(expectedMac));
}

function decodeBasicAuthorization(authHeader) {
    if (!authHeader || typeof authHeader !== 'string') return null;
    const match = authHeader.match(/^Basic\s+([A-Za-z0-9+/=]+)$/i);
    if (!match) return null;
    try {
        const binary = atob(match[1]);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) {
            bytes[i] = binary.charCodeAt(i);
        }
        const decoded = new TextDecoder().decode(bytes);
        const colonIdx = decoded.indexOf(':');
        if (colonIdx < 0) return null;
        return {
            username: decoded.slice(0, colonIdx),
            password: decoded.slice(colonIdx + 1)
        };
    } catch {
        return null;
    }
}

async function verifyBasicAuthHeader(authHeader, config) {
    const parsed = decodeBasicAuthorization(authHeader);
    if (!parsed) return false;
    return verifyAdminCredentials(parsed.username, parsed.password, config);
}

function extractApiTokenCandidate(c) {
    const authHeader = c.req.header('Authorization');
    if (authHeader && typeof authHeader === 'string') {
        const m = authHeader.match(/^Bearer\s+(.+)$/i);
        if (m && m[1] && m[1].trim()) {
            return m[1].trim();
        }
    }
    const xApiKey = c.req.header('X-API-Key');
    if (xApiKey && typeof xApiKey === 'string' && xApiKey.trim()) {
        return xApiKey.trim();
    }
    return '';
}

async function verifyScopedApiToken(candidateToken, config) {
    const configured = typeof config?.apiToken === 'string' ? config.apiToken.trim() : '';
    if (!configured || !candidateToken || typeof candidateToken !== 'string') {
        return false;
    }
    const [actualHash, expectedHash] = await Promise.all([
        crypto.subtle.digest('SHA-256', encoder.encode(`subsinker-api-token:${candidateToken}`)),
        crypto.subtle.digest('SHA-256', encoder.encode(`subsinker-api-token:${configured}`))
    ]);
    return constantTimeEqualBytes(new Uint8Array(actualHash), new Uint8Array(expectedHash));
}

async function issuePasskeyChallengeToken(config, { purpose, rpId, origin, ttlSeconds = CHALLENGE_TTL_SECONDS }) {
    const expiresAt = Math.floor(Date.now() / 1000) + ttlSeconds;
    const nonce = randomHex(12);
    const challengeBytes = new Uint8Array(32);
    crypto.getRandomValues(challengeBytes);
    const challenge = bytesToBase64Url(challengeBytes);
    const key = await getHmacKey(config, 'passkey-challenge');
    const mac = await crypto.subtle.sign(
        'HMAC',
        key,
        encoder.encode(`passkey:${purpose}:${rpId}:${origin}:${expiresAt}:${nonce}:${challenge}`)
    );
    return {
        challenge,
        challengeToken: `${expiresAt}.${nonce}.${challenge}.${bytesToBase64Url(new Uint8Array(mac))}`
    };
}

async function verifyPasskeyChallengeToken(token, { purpose, rpId, origin, config }) {
    if (typeof token !== 'string' || !token) {
        return { ok: false, message: '缺少通行密钥挑战令牌。' };
    }
    const parts = token.split('.');
    if (parts.length !== 4) {
        return { ok: false, message: '通行密钥挑战令牌格式无效。' };
    }
    const [expStr, nonce, challenge, macB64] = parts;
    const expiresAt = Number(expStr);
    const nowSec = Math.floor(Date.now() / 1000);
    if (!Number.isInteger(expiresAt) || expiresAt <= nowSec) {
        return { ok: false, message: '通行密钥验证已超时，请重新点击验证。' };
    }
    if (!/^[0-9a-f]{24}$/.test(nonce) || !challenge || challenge.length < 32) {
        return { ok: false, message: '通行密钥挑战参数异常。' };
    }
    if (!burnChallengeNonce(`pk_${nonce}`, expiresAt)) {
        return { ok: false, message: '该通行密钥挑战已被使用，请重试。' };
    }
    const key = await getHmacKey(config, 'passkey-challenge');
    const expectedMac = await crypto.subtle.sign(
        'HMAC',
        key,
        encoder.encode(`passkey:${purpose}:${rpId}:${origin}:${expiresAt}:${nonce}:${challenge}`)
    );
    const expectedMacB64 = bytesToBase64Url(new Uint8Array(expectedMac));
    const matches = constantTimeEqualBytes(encoder.encode(macB64), encoder.encode(expectedMacB64));
    if (!matches) {
        return { ok: false, message: '通行密钥挑战签名无效。' };
    }
    return { ok: true, challenge };
}

function buildSessionSetCookie(token, { isSecure, persistent }) {
    const attrs = [
        `${SESSION_COOKIE_NAME}=${token}`,
        'HttpOnly',
        'Path=/',
        'SameSite=Lax'
    ];
    if (persistent) {
        attrs.push(`Max-Age=${REMEMBER_MAX_AGE_SECONDS}`);
    }
    if (isSecure) {
        attrs.push('Secure');
    }
    return attrs.join('; ');
}

function buildClearSessionCookie(isSecure) {
    const attrs = [
        `${SESSION_COOKIE_NAME}=`,
        'HttpOnly',
        'Path=/',
        'SameSite=Lax',
        'Max-Age=0'
    ];
    if (isSecure) {
        attrs.push('Secure');
    }
    return attrs.join('; ');
}

export function withPrivateAccess(app, config, kv = null) {
    if (!config.privateMode) return app;

    const secured = new Hono();

    const STATIC_BUNDLE_PATHS = new Set(['/assets/subsinker-editor.js', '/assets/subsinker-converter.js']);
    const WORKSPACE_VIEW_PATHS = new Set(['/', '/converter', '/rules']);

    secured.use('*', async (c, next) => {
        await next();
        if (!STATIC_BUNDLE_PATHS.has(c.req.path)) {
            c.header('Cache-Control', 'no-store');
        }
        c.header('Referrer-Policy', 'no-referrer');
        c.header('X-Content-Type-Options', 'nosniff');
        c.header('X-Frame-Options', 'DENY');
        c.header('X-Robots-Tag', 'noindex, nofollow');
    });

    secured.use('*', async (c, next) => {
        // Fail closed during first deployment or after a secret is removed.
        if (!config.adminPassword) return c.text('管理员密码尚未配置。', 503);

        const readOnly = ['GET', 'HEAD'].includes(c.req.method);
        const subscription = /^\/[abcxslqfk]\/[A-Za-z0-9_-]{24,128}$/.test(c.req.path);
        if (readOnly && (subscription || c.req.path === '/favicon.ico' || STATIC_BUNDLE_PATHS.has(c.req.path))) return next();

        const reqUrl = new URL(c.req.url);
        const isSecure = reqUrl.protocol === 'https:';
        const clientIp = getClientIp(c);

        const turnstileEnabled = Boolean(config.turnstileSiteKey && config.turnstileSecretKey);

        const createChallengePayload = async () => {
            const ipRec = getIpRecord(clientIp);
            const difficulty = ipRec.failCount >= 2 ? ELEVATED_POW_DIFFICULTY : BASE_POW_DIFFICULTY;
            const { expression, answer } = generateArithmeticQuestion();
            const svg = renderArithmeticCaptchaSvg(expression);
            const [issued, storedPasskeys] = await Promise.all([
                issueSignedChallenge(config, { clientIp, answer, difficulty }),
                kv ? readPasskeyStore(kv).catch(() => []) : Promise.resolve([])
            ]);
            return {
                ok: true,
                svg,
                challengeToken: issued.challengeToken,
                powDifficulty: issued.powDifficulty,
                turnstileSiteKey: turnstileEnabled ? config.turnstileSiteKey : '',
                turnstileEnabled,
                turnstileStrict: Boolean(config.turnstileStrict),
                passkeySupported: Boolean(kv),
                hasPasskeys: Array.isArray(storedPasskeys) && storedPasskeys.length > 0
            };
        };

        // Stateless SVG arithmetic captcha + WebCrypto PoW challenge endpoint
        if (c.req.method === 'GET' && c.req.path === '/auth/challenge') {
            if (!consumeChallengeQuota(clientIp)) {
                return c.json({ ok: false, message: '验证码请求过于频繁，请稍后再试。' }, 429);
            }
            return c.json(await createChallengePayload());
        }

        if (!readOnly) {
            const origin = c.req.header('Origin');
            if ((origin && origin !== reqUrl.origin)
                || c.req.header('Sec-Fetch-Site') === 'cross-site') {
                return c.text('拒绝跨站写入。', 403);
            }
            const isDeleteWithoutBody = c.req.method === 'DELETE' && c.req.path.startsWith('/auth/passkey/credentials/');
            if (!isDeleteWithoutBody) {
                const contentType = c.req.header('Content-Type')?.split(';')[0].trim().toLowerCase();
                if (contentType !== 'application/json') return c.text('请使用 JSON 请求。', 415);
            }

            const maxBody = c.req.path === '/auth/login'
                ? LOGIN_MAX_BODY_BYTES
                : (c.req.path.startsWith('/auth/passkey/') ? PASSKEY_MAX_BODY_BYTES : ADMIN_POST_MAX_BODY_BYTES);
            const declaredLength = Number(c.req.header('Content-Length') || 0);
            if (declaredLength > maxBody) {
                return c.text('请求体超出安全大小上限。', 413);
            }
        }

        // Unauthenticated Passkey assertion challenge options (0 KV writes)
        if (c.req.method === 'POST' && c.req.path === '/auth/passkey/login-options') {
            const lockSec = getLockoutRemainingSeconds(clientIp);
            if (lockSec > 0) {
                c.header('Retry-After', String(lockSec));
                return c.json({ ok: false, locked: true, message: '尝试次数过多，请稍后再试。' }, 429);
            }
            if (!consumeChallengeQuota(clientIp)) {
                return c.json({ ok: false, message: '请求过于频繁，请稍后再试。' }, 429);
            }
            if (!kv) {
                return c.json({ ok: false, message: '当前环境未绑定 KV 存储，无法使用通行密钥。' }, 503);
            }
            const creds = await readPasskeyStore(kv);
            if (!creds.length) {
                return c.json({ ok: false, hasPasskeys: false, message: '尚未绑定通行密钥，请先使用密码登录后在顶部导航栏「通行密钥」中绑定当前设备。' }, 404);
            }
            const { rpId, origin } = resolveRpIdAndOrigin(c.req.url);
            const { challenge, challengeToken } = await issuePasskeyChallengeToken(config, {
                purpose: 'login',
                rpId,
                origin
            });
            return c.json({
                ok: true,
                hasPasskeys: true,
                challengeToken,
                options: {
                    challenge,
                    rpId,
                    timeout: 60000,
                    userVerification: 'preferred',
                    allowCredentials: creds.map(cr => ({
                        type: 'public-key',
                        id: cr.id,
                        ...(Array.isArray(cr.transports) && cr.transports.length > 0 ? { transports: cr.transports } : {})
                    }))
                }
            });
        }

        // Unauthenticated Passkey passwordless & CAPTCHA-free login (0 KV writes!)
        if (c.req.method === 'POST' && c.req.path === '/auth/passkey/login') {
            const lockSec = getLockoutRemainingSeconds(clientIp);
            if (lockSec > 0) {
                const mins = Math.max(1, Math.ceil(lockSec / 60));
                c.header('Retry-After', String(lockSec));
                return c.json({
                    ok: false,
                    locked: true,
                    message: `验证失败次数过多，当前 IP 已临时锁定，请约 ${mins} 分钟后再试。`
                }, 429);
            }
            if (!kv) {
                return c.json({ ok: false, message: '当前环境未绑定 KV 存储。' }, 503);
            }
            let rawText;
            try {
                rawText = await c.req.text();
            } catch {
                return c.json({ ok: false, message: '请求读取失败。' }, 400);
            }
            if (encoder.encode(rawText).byteLength > PASSKEY_MAX_BODY_BYTES) {
                return c.json({ ok: false, message: '请求体积超限。' }, 413);
            }
            let body;
            try {
                body = JSON.parse(rawText);
            } catch {
                return c.json({ ok: false, message: '请求格式无效。' }, 400);
            }
            const { rpId, origin } = resolveRpIdAndOrigin(c.req.url);
            const tokenCheck = await verifyPasskeyChallengeToken(body?.challengeToken, {
                purpose: 'login',
                rpId,
                origin,
                config
            });
            if (!tokenCheck.ok) {
                recordAuthFailure(clientIp);
                return c.json({ ok: false, message: tokenCheck.message }, 400);
            }
            try {
                await verifyPasskeyAssertion(kv, {
                    payload: body?.credential,
                    expectedChallenge: tokenCheck.challenge,
                    expectedOrigin: origin,
                    expectedRpId: rpId
                });
            } catch (err) {
                recordAuthFailure(clientIp);
                return c.json({ ok: false, message: err?.message || '通行密钥验证失败。' }, 401);
            }

            clearAuthFailures(clientIp);
            const remember = body?.remember !== false;
            const ttl = remember ? REMEMBER_MAX_AGE_SECONDS : TRANSIENT_SESSION_SECONDS;
            const sessionToken = await signSessionToken(config, ttl);
            c.header('Set-Cookie', buildSessionSetCookie(sessionToken, { isSecure, persistent: remember }));
            return c.json({ ok: true });
        }

        if (c.req.method === 'POST' && c.req.path === '/auth/login') {
            const lockSec = getLockoutRemainingSeconds(clientIp);
            if (lockSec > 0) {
                const mins = Math.max(1, Math.ceil(lockSec / 60));
                c.header('Retry-After', String(lockSec));
                return c.json({
                    ok: false,
                    locked: true,
                    message: `登录失败次数过多，当前 IP 已临时保护锁定，请约 ${mins} 分钟后再试。`
                }, 429);
            }

            let rawText;
            try {
                rawText = await c.req.text();
            } catch {
                return c.json({ ok: false, message: '请求读取失败。' }, 400);
            }
            if (encoder.encode(rawText).byteLength > LOGIN_MAX_BODY_BYTES) {
                return c.json({ ok: false, message: '登录请求体积超限。' }, 413);
            }

            let body;
            try {
                body = JSON.parse(rawText);
            } catch {
                return c.json({ ok: false, message: '请求格式无效。' }, 400);
            }

            // Honeypot trap for automated credential-stuffing bots
            if (typeof body?.website === 'string' && body.website.trim() !== '') {
                recordAuthFailure(clientIp);
                return c.json({ ok: false, message: '安全验证未通过。' }, 400);
            }

            // Human challenge verification:
            // 1. When Cloudflare Turnstile (TURNSTILE_SITE_KEY + TURNSTILE_SECRET_KEY) is configured,
            //    a valid Turnstile token directly replaces arithmetic SVG CAPTCHA + PoW!
            // 2. Unless TURNSTILE_STRICT=true, emergency local fallback (useLocalFallback=true) still allows
            //    single-use HMAC SVG CAPTCHA + SHA-256 PoW when challenges.cloudflare.com is unreachable.
            if (config.turnstileSecretKey) {
                const wantsLocalFallback = body?.useLocalFallback === true && !config.turnstileStrict;
                if (wantsLocalFallback) {
                    const fallbackCheck = await verifyLoginChallenge({
                        challengeToken: body?.challengeToken,
                        captchaAnswer: body?.captchaAnswer,
                        powNonce: body?.powNonce,
                        clientIp,
                        config
                    });
                    if (!fallbackCheck.ok) {
                        recordAuthFailure(clientIp);
                        return c.json({ ok: false, message: fallbackCheck.message }, 400);
                    }
                } else {
                    const turnstileOk = await verifyTurnstileToken(
                        body?.turnstileToken,
                        clientIp,
                        config.turnstileSecretKey
                    );
                    if (!turnstileOk) {
                        recordAuthFailure(clientIp);
                        return c.json({ ok: false, message: 'Cloudflare Turnstile 人机挑战未通过，请重试。' }, 400);
                    }
                }
            } else {
                // Built-in stateless HMAC SVG captcha + WebCrypto SHA-256 Proof-of-Work
                const challengeCheck = await verifyLoginChallenge({
                    challengeToken: body?.challengeToken,
                    captchaAnswer: body?.captchaAnswer,
                    powNonce: body?.powNonce,
                    clientIp,
                    config
                });
                if (!challengeCheck.ok) {
                    recordAuthFailure(clientIp);
                    return c.json({ ok: false, message: challengeCheck.message }, 400);
                }
            }

            const username = typeof body?.username === 'string' && body.username.trim()
                ? body.username.trim()
                : config.adminUsername;
            const password = typeof body?.password === 'string' ? body.password : '';
            const remember = body?.remember !== false;

            const valid = await verifyAdminCredentials(username, password, config);
            if (!valid) {
                const rec = recordAuthFailure(clientIp);
                const remaining = Math.max(0, MAX_FAILURES_BEFORE_LOCK - rec.failCount);
                const hint = remaining === 0
                    ? '错误次数已达上限，当前 IP 已临时锁定 15 分钟。'
                    : `账号或密码不正确（还可尝试 ${remaining} 次）。`;
                return c.json({ ok: false, message: hint }, 401);
            }

            clearAuthFailures(clientIp);
            const ttl = remember ? REMEMBER_MAX_AGE_SECONDS : TRANSIENT_SESSION_SECONDS;
            const token = await signSessionToken(config, ttl);
            c.header('Set-Cookie', buildSessionSetCookie(token, { isSecure, persistent: remember }));
            return c.json({ ok: true });
        }

        if (c.req.method === 'POST' && c.req.path === '/auth/logout') {
            c.header('Set-Cookie', buildClearSessionCookie(isSecure));
            return c.json({ ok: true });
        }

        let isFullAdminAuthed = await verifySessionCookie(c.req.header('Cookie'), config);

        if (!isFullAdminAuthed) {
            const authHeader = c.req.header('Authorization');
            const apiTokenCandidate = extractApiTokenCandidate(c);
            if (authHeader || apiTokenCandidate) {
                const lockSec = getLockoutRemainingSeconds(clientIp);
                if (lockSec > 0) {
                    c.header('Retry-After', String(lockSec));
                    return c.text('认证失败次数过多，当前 IP 已临时锁定，请稍后再试。', 429);
                }
                if (authHeader && /^Basic\s+/i.test(authHeader)) {
                    const basicAuthed = await verifyBasicAuthHeader(authHeader, config);
                    if (basicAuthed) {
                        clearAuthFailures(clientIp);
                        isFullAdminAuthed = true;
                    } else {
                        recordAuthFailure(clientIp);
                    }
                } else if (apiTokenCandidate) {
                    const tokenAuthed = await verifyScopedApiToken(apiTokenCandidate, config);
                    if (tokenAuthed) {
                        clearAuthFailures(clientIp);
                        // Scoped API_TOKEN is restricted to programmatic API & subscription conversion routes;
                        // it never grants access to /auth/* Passkey management or HTML admin pages.
                        if (!c.req.path.startsWith('/auth/') && !WORKSPACE_VIEW_PATHS.has(c.req.path)) {
                            return next();
                        }
                        return c.text('API_TOKEN 仅限调用 API 与订阅生成接口，不可用于后台账号管理。', 403);
                    }
                    recordAuthFailure(clientIp);
                } else if (authHeader) {
                    recordAuthFailure(clientIp);
                }
            }
        }

        if (isFullAdminAuthed) {
            // Authenticated Passkey Registration & Management Endpoints
            if (c.req.method === 'GET' && c.req.path === '/auth/passkey/credentials') {
                if (!kv) {
                    return c.json({ ok: true, available: false, items: [] });
                }
                const items = await listPasskeysSafe(kv);
                return c.json({ ok: true, available: true, items });
            }

            if (c.req.method === 'POST' && c.req.path === '/auth/passkey/register-options') {
                if (!kv) {
                    return c.json({ ok: false, message: '当前环境未绑定 KV 存储，无法注册通行密钥。' }, 503);
                }
                const existing = await readPasskeyStore(kv);
                const { rpId, origin } = resolveRpIdAndOrigin(c.req.url);
                const { challenge, challengeToken } = await issuePasskeyChallengeToken(config, {
                    purpose: 'register',
                    rpId,
                    origin
                });
                return c.json({
                    ok: true,
                    challengeToken,
                    options: {
                        challenge,
                        rp: { name: 'Subsinker', id: rpId },
                        user: {
                            id: bytesToBase64Url(encoder.encode(`admin:${config.adminUsername}`)),
                            name: config.adminUsername,
                            displayName: `${config.adminUsername} (Subsinker)`
                        },
                        pubKeyCredParams: [
                            { type: 'public-key', alg: -7 },
                            { type: 'public-key', alg: -8 },
                            { type: 'public-key', alg: -257 }
                        ],
                        timeout: 60000,
                        attestation: 'none',
                        authenticatorSelection: {
                            residentKey: 'preferred',
                            userVerification: 'preferred'
                        },
                        excludeCredentials: existing.map(cr => ({
                            type: 'public-key',
                            id: cr.id,
                            ...(Array.isArray(cr.transports) && cr.transports.length > 0 ? { transports: cr.transports } : {})
                        }))
                    }
                });
            }

            if (c.req.method === 'POST' && c.req.path === '/auth/passkey/register') {
                if (!kv) {
                    return c.json({ ok: false, message: '当前环境未绑定 KV 存储。' }, 503);
                }
                let body;
                try {
                    body = await c.req.json();
                } catch {
                    return c.json({ ok: false, message: '请求格式无效。' }, 400);
                }
                const { rpId, origin } = resolveRpIdAndOrigin(c.req.url);
                const tokenCheck = await verifyPasskeyChallengeToken(body?.challengeToken, {
                    purpose: 'register',
                    rpId,
                    origin,
                    config
                });
                if (!tokenCheck.ok) {
                    return c.json({ ok: false, message: tokenCheck.message }, 400);
                }
                try {
                    const saved = await verifyAndSavePasskeyRegistration(kv, {
                        payload: body?.credential,
                        expectedChallenge: tokenCheck.challenge,
                        expectedOrigin: origin,
                        expectedRpId: rpId
                    });
                    return c.json({ ok: true, ...saved });
                } catch (err) {
                    return c.json({ ok: false, message: err?.message || '绑定通行密钥失败。' }, 400);
                }
            }

            if (c.req.method === 'DELETE' && c.req.path.startsWith('/auth/passkey/credentials/')) {
                if (!kv) {
                    return c.json({ ok: false, message: '当前环境未绑定 KV 存储。' }, 503);
                }
                const credId = decodeURIComponent(c.req.path.slice('/auth/passkey/credentials/'.length)).trim();
                if (!credId) {
                    return c.json({ ok: false, message: '缺少凭据 ID。' }, 400);
                }
                const result = await deletePasskeyById(kv, credId);
                return c.json({ ok: true, ...result });
            }

            return next();
        }

        if (readOnly && WORKSPACE_VIEW_PATHS.has(c.req.path)) {
            const lang = resolveLanguage(c.req.query('lang') || 'zh-CN');
            const initialChallenge = await createChallengePayload();
            return c.html(
                LoginPage({
                    lang,
                    defaultUsername: config.adminUsername,
                    turnstileSiteKey: turnstileEnabled ? config.turnstileSiteKey : '',
                    turnstileStrict: Boolean(config.turnstileStrict),
                    passkeySupported: Boolean(kv),
                    initialChallenge
                }),
                401
            );
        }

        return c.text('未登录或会话已过期，请重新登录。', 401);
    });

    secured.route('/', app);
    return secured;
}
