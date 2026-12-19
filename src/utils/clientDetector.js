/**
 * Proxy client User-Agent classification for `/a/:code` adaptive subscription delivery
 * and optional `client_only=true` anti-browser / anti-crawler guard.
 */

const BROWSER_ONLY_MARKERS = /(?:mozilla\/5\.0|applewebkit\/|chrome\/|safari\/|firefox\/|edg\/|opr\/)/i;
const CRAWLER_BOT_MARKERS = /(?:telegrambot|micromessenger|wechat|qqbrowser|dingtalk|feishu|lark|slackbot|discordbot|twitterbot|facebookexternalhit|whatsapp|linkedinbot|googlebot|bingbot|bytespider|baiduspider|yandexbot|ahrefsbot|semrushbot|applebot|petalbot)/i;

const SINGBOX_CLIENT_RE = /(?:sing-box|sfi\/|sfa\/|sfm\/|sft\/|singbox)/i;
const SURGE_CLIENT_RE = /(?:^|[\s/])surge(?:[\s/-]|$)/i;
const CLASH_CLIENT_RE = /(?:clash|mihomo|stash|verge|flclash|surfboard|meowx|openclash|nikki|momo|koala-clash|prizm)/i;
const URI_CLIENT_RE = /(?:shadowrocket|quantumult|loon|v2ray|xray|hiddify|nekobox|nekoray|karing|happ|streisand|v2box|fair|kitsunebi|pharos|potatso|passwall|ssrplus|homeproxy|wingy|igniter|sagernet|matsuri|anxray|outline)/i;

/**
 * Check whether the incoming User-Agent belongs to a known proxy client
 * (as opposed to a general web browser, chat link-preview crawler, or empty scanner).
 */
export function isRecognizedProxyClientUa(userAgent = '') {
    if (!userAgent || typeof userAgent !== 'string') {
        return false;
    }
    const ua = userAgent.trim();
    if (!ua) return false;

    if (CRAWLER_BOT_MARKERS.test(ua)) {
        return false;
    }

    if (
        SINGBOX_CLIENT_RE.test(ua) ||
        SURGE_CLIENT_RE.test(ua) ||
        CLASH_CLIENT_RE.test(ua) ||
        URI_CLIENT_RE.test(ua)
    ) {
        return true;
    }

    // Reject standard browser User-Agents and unknown generic HTTP scanners
    if (BROWSER_ONLY_MARKERS.test(ua)) {
        return false;
    }

    return false;
}

/**
 * Map a client's User-Agent to the optimal Xuker subscription endpoint (`clash` | `singbox` | `surge` | `xray`).
 * Defaults to `'clash'` when unknown and not blocked by `client_only`.
 */
export function detectClientTargetFromUserAgent(userAgent = '', fallback = 'clash') {
    if (!userAgent || typeof userAgent !== 'string') {
        return fallback;
    }
    const ua = userAgent.trim();
    if (!ua) return fallback;

    if (SINGBOX_CLIENT_RE.test(ua)) {
        return 'singbox';
    }
    if (SURGE_CLIENT_RE.test(ua)) {
        return 'surge';
    }
    // Check Clash/Mihomo family before V2Ray/URI family (some clients include both tokens)
    if (CLASH_CLIENT_RE.test(ua)) {
        return 'clash';
    }
    if (URI_CLIENT_RE.test(ua)) {
        return 'xray';
    }
    return fallback;
}

/**
 * Protocol compatibility matrix across Xuker's 4 target output formats.
 */
const SURGE_SUPPORTED_PROTOCOLS = new Set([
    'SS', 'SHADOWSOCKS', 'VMESS', 'TROJAN', 'HYSTERIA2', 'HY2', 'TUIC', 'SOCKS5', 'SOCKS', 'HTTP', 'HTTPS', 'SNELL'
]);

const SINGBOX_UNSUPPORTED_PROTOCOLS = new Set([
    'SSR', 'SNELL'
]);

const XRAY_URI_UNSUPPORTED_PROTOCOLS = new Set([
    'SNELL', 'WIREGUARD', 'WG'
]);

export function getProtocolClientCompatibility(rawProtocol = '') {
    const proto = String(rawProtocol || '').trim().toUpperCase();
    if (!proto) {
        return { clash: true, singbox: true, surge: true, xray: true, unsupportedClients: [] };
    }
    const clash = true;
    const singbox = !SINGBOX_UNSUPPORTED_PROTOCOLS.has(proto);
    const surge = SURGE_SUPPORTED_PROTOCOLS.has(proto);
    const xray = !XRAY_URI_UNSUPPORTED_PROTOCOLS.has(proto);

    const unsupportedClients = [];
    if (!singbox) unsupportedClients.push('Sing-Box');
    if (!surge) unsupportedClients.push('Surge');
    if (!xray) unsupportedClients.push('URI/Xray');

    return { clash, singbox, surge, xray, unsupportedClients };
}
