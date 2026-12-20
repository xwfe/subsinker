/**
 * Proxy client User-Agent classification for `/a/:code` adaptive subscription delivery,
 * optional `client_only=true` anti-browser / anti-crawler guard, and multi-target protocol compatibility.
 */

const BROWSER_ONLY_MARKERS = /(?:mozilla\/5\.0|applewebkit\/|chrome\/|safari\/|firefox\/|edg\/|opr\/)/i;
const CRAWLER_BOT_MARKERS = /(?:telegrambot|micromessenger|wechat|qqbrowser|dingtalk|feishu|lark|slackbot|discordbot|twitterbot|facebookexternalhit|whatsapp|linkedinbot|googlebot|bingbot|bytespider|baiduspider|yandexbot|ahrefsbot|semrushbot|applebot|petalbot)/i;

const SINGBOX_CLIENT_RE = /(?:sing-box|sfi\/|sfa\/|sfm\/|sft\/|singbox)/i;
const SURGE_CLIENT_RE = /(?:^|[\s/])surge(?:[\s/-]|$)/i;
const LOON_CLIENT_RE = /(?:^|[\s/])loon(?:[\s/-]|$)/i;
const QUANX_CLIENT_RE = /(?:quantumult(?:%20|[\s/_-])*x\b|^quantumult\/)/i;
const SURFBOARD_CLIENT_RE = /\bsurfboard\b/i;
const CLASH_CLIENT_RE = /(?:clash|mihomo|stash|verge|flclash|meowx|openclash|nikki|momo|koala-clash|prizm)/i;
const URI_CLIENT_RE = /(?:shadowrocket|quantumult|v2ray|xray|hiddify|nekobox|nekoray|karing|happ|streisand|v2box|fair|kitsunebi|pharos|potatso|passwall|ssrplus|homeproxy|wingy|igniter|sagernet|matsuri|anxray|outline)/i;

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
        LOON_CLIENT_RE.test(ua) ||
        QUANX_CLIENT_RE.test(ua) ||
        SURFBOARD_CLIENT_RE.test(ua) ||
        CLASH_CLIENT_RE.test(ua) ||
        URI_CLIENT_RE.test(ua)
    ) {
        return true;
    }

    if (BROWSER_ONLY_MARKERS.test(ua)) {
        return false;
    }

    return false;
}

/**
 * Map a client's User-Agent to the optimal SubSinker subscription endpoint
 * (`clash` | `singbox` | `surge` | `loon` | `quanx` | `surfboard` | `xray`).
 * Defaults to `'clash'` when unknown and not blocked by `client_only`.
 */
export function detectClientTargetFromUserAgent(userAgent = '', fallback = 'clash') {
    if (!userAgent || typeof userAgent !== 'string') {
        return fallback;
    }
    const ua = userAgent.trim();
    if (!ua) return fallback;

    if (SINGBOX_CLIENT_RE.test(ua)) return 'singbox';
    if (SURGE_CLIENT_RE.test(ua)) return 'surge';
    if (LOON_CLIENT_RE.test(ua)) return 'loon';
    if (QUANX_CLIENT_RE.test(ua)) return 'quanx';
    if (SURFBOARD_CLIENT_RE.test(ua)) return 'surfboard';
    if (CLASH_CLIENT_RE.test(ua)) return 'clash';
    if (URI_CLIENT_RE.test(ua)) return 'xray';
    return fallback;
}

const SURGE_SUPPORTED_PROTOCOLS = new Set([
    'SS', 'SHADOWSOCKS', 'VMESS', 'TROJAN', 'HYSTERIA2', 'HY2', 'TUIC', 'SOCKS5', 'SOCKS', 'HTTP', 'HTTPS', 'SNELL'
]);

const LOON_SUPPORTED_PROTOCOLS = new Set([
    'SS', 'SHADOWSOCKS', 'SSR', 'VMESS', 'TROJAN', 'HYSTERIA2', 'HY2', 'TUIC', 'SOCKS5', 'SOCKS', 'HTTP', 'HTTPS'
]);

const QUANX_SUPPORTED_PROTOCOLS = new Set([
    'SS', 'SHADOWSOCKS', 'SSR', 'VMESS', 'TROJAN', 'SOCKS5', 'SOCKS', 'HTTP', 'HTTPS'
]);

const SURFBOARD_SUPPORTED_PROTOCOLS = new Set([
    'SS', 'SHADOWSOCKS', 'VMESS', 'TROJAN', 'HYSTERIA2', 'HY2', 'SOCKS5', 'SOCKS', 'HTTP', 'HTTPS'
]);

const CLASH_LEGACY_SUPPORTED_PROTOCOLS = new Set([
    'SS', 'SHADOWSOCKS', 'SSR', 'VMESS', 'TROJAN', 'SOCKS5', 'SOCKS', 'HTTP', 'HTTPS', 'WIREGUARD', 'WG', 'SNELL'
]);

const SINGBOX_UNSUPPORTED_PROTOCOLS = new Set([
    'SSR', 'SNELL', 'MIERU', 'SUDOKU', 'MASQUE', 'SSH'
]);

const XRAY_URI_UNSUPPORTED_PROTOCOLS = new Set([
    'MIERU', 'SUDOKU', 'MASQUE', 'SSH'
]);

const CORE_XRAY_UNSUPPORTED_PROTOCOLS = new Set([
    'SNELL', 'WIREGUARD', 'WG', 'MIERU', 'SUDOKU', 'MASQUE', 'SSH'
]);

export const TARGET_FORMAT_SPECS = {
    'clash-meta': {
        id: 'clash-meta',
        label: 'Clash Meta (Mihomo)',
        badge: 'YAML',
        ext: 'yaml',
        cmMode: 'yaml',
        supportedSummary: '全协议支持（SS / SSR / VMess / VLESS / Trojan / Hysteria 1&2 / TUIC v5 / AnyTLS / WireGuard / HTTP / SOCKS5）'
    },
    'clash-legacy': {
        id: 'clash-legacy',
        label: 'Clash Legacy (Premium)',
        badge: 'YAML',
        ext: 'yaml',
        cmMode: 'yaml',
        supportedSummary: '仅旧版内核协议（SS / SSR / VMess / Trojan / WireGuard / HTTP / SOCKS5），自动过滤 VLESS / Hysteria / TUIC / AnyTLS / Reality'
    },
    singbox: {
        id: 'singbox',
        label: 'Sing-Box',
        badge: 'JSON',
        ext: 'json',
        cmMode: 'jsonc',
        supportedSummary: '现代全协议（SS / VMess / VLESS / Trojan / Hysteria 1&2 / TUIC v5 / AnyTLS / WireGuard / HTTP / SOCKS5），自动过滤 SSR / Snell'
    },
    surge: {
        id: 'surge',
        label: 'Surge 5',
        badge: 'CONF',
        ext: 'conf',
        cmMode: 'config',
        supportedSummary: '支持 SS / VMess / Trojan / Hysteria2 / TUIC v5 / Snell / HTTP / SOCKS5，自动过滤 VLESS / SSR / WireGuard / AnyTLS'
    },
    loon: {
        id: 'loon',
        label: 'Loon',
        badge: 'CONF',
        ext: 'conf',
        cmMode: 'config',
        supportedSummary: '支持 SS / SSR / VMess / Trojan / Hysteria2 / TUIC v5 / HTTP / SOCKS5，自动过滤 VLESS / WireGuard / AnyTLS'
    },
    quanx: {
        id: 'quanx',
        label: 'Quantumult X',
        badge: 'CONF',
        ext: 'conf',
        cmMode: 'config',
        supportedSummary: '支持 SS / SSR / VMess / Trojan / HTTP / SOCKS5，自动过滤 VLESS / Hysteria / TUIC / WireGuard / AnyTLS'
    },
    surfboard: {
        id: 'surfboard',
        label: 'Surfboard',
        badge: 'CONF',
        ext: 'conf',
        cmMode: 'config',
        supportedSummary: '支持 SS / VMess / Trojan / Hysteria2 / HTTP / SOCKS5，自动过滤 VLESS / SSR / TUIC / WireGuard / AnyTLS'
    },
    uri: {
        id: 'uri',
        label: '代理分享链接 (URI)',
        badge: 'URI',
        ext: 'txt',
        cmMode: 'mixed',
        supportedSummary: '支持 13 种标准与扩展分享链接（ss / ssr / vmess / vless / trojan / hy2 / hysteria / tuic / anytls / wireguard / snell / socks5 / http）'
    },
    base64: {
        id: 'base64',
        label: 'Base64 通用订阅',
        badge: 'BASE64',
        ext: 'txt',
        cmMode: 'mixed',
        supportedSummary: '将全部可分享节点 URI 编码为单段 Base64 通用订阅体'
    }
};

export function isProtocolSupportedByTarget(rawProtocol = '', targetFormat = 'clash-meta', hasReality = false, transportType = '') {
    const proto = String(rawProtocol || '').trim().toUpperCase();
    const net = String(transportType || '').trim().toLowerCase();
    const isXhttp = net === 'xhttp' || net === 'splithttp';
    if (!proto) return true;
    switch (targetFormat) {
        case 'clash-meta':
            return true;
        case 'clash-legacy':
            return !hasReality && !isXhttp && CLASH_LEGACY_SUPPORTED_PROTOCOLS.has(proto);
        case 'singbox':
            return !isXhttp && !SINGBOX_UNSUPPORTED_PROTOCOLS.has(proto);
        case 'surge':
            return !hasReality && !isXhttp && SURGE_SUPPORTED_PROTOCOLS.has(proto);
        case 'loon':
            return !hasReality && !isXhttp && LOON_SUPPORTED_PROTOCOLS.has(proto);
        case 'quanx':
            return !hasReality && !isXhttp && QUANX_SUPPORTED_PROTOCOLS.has(proto);
        case 'surfboard':
            return !hasReality && !isXhttp && SURFBOARD_SUPPORTED_PROTOCOLS.has(proto);
        case 'uri':
        case 'base64':
            return !XRAY_URI_UNSUPPORTED_PROTOCOLS.has(proto);
        default:
            return true;
    }
}

export function getProtocolClientCompatibility(rawProtocol = '') {
    const proto = String(rawProtocol || '').trim().toUpperCase();
    if (!proto) {
        return {
            clash: true,
            clashLegacy: true,
            singbox: true,
            surge: true,
            loon: true,
            quanx: true,
            surfboard: true,
            xray: true,
            unsupportedClients: [],
            extendedUnsupportedClients: []
        };
    }
    const clash = true;
    const clashLegacy = CLASH_LEGACY_SUPPORTED_PROTOCOLS.has(proto);
    const singbox = !SINGBOX_UNSUPPORTED_PROTOCOLS.has(proto);
    const surge = SURGE_SUPPORTED_PROTOCOLS.has(proto);
    const loon = LOON_SUPPORTED_PROTOCOLS.has(proto);
    const quanx = QUANX_SUPPORTED_PROTOCOLS.has(proto);
    const surfboard = SURFBOARD_SUPPORTED_PROTOCOLS.has(proto);
    const xray = !CORE_XRAY_UNSUPPORTED_PROTOCOLS.has(proto);

    const unsupportedClients = [];
    if (!singbox) unsupportedClients.push('Sing-Box');
    if (!surge) unsupportedClients.push('Surge');
    if (!xray) unsupportedClients.push('URI/Xray');

    const extendedUnsupportedClients = [...unsupportedClients];
    if (!loon) extendedUnsupportedClients.push('Loon');
    if (!quanx) extendedUnsupportedClients.push('QuanX');
    if (!surfboard) extendedUnsupportedClients.push('Surfboard');
    if (!clashLegacy) extendedUnsupportedClients.push('Clash Legacy');

    return {
        clash,
        clashLegacy,
        singbox,
        surge,
        loon,
        quanx,
        surfboard,
        xray,
        unsupportedClients,
        extendedUnsupportedClients
    };
}
