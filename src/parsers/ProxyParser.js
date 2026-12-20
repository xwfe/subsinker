import { parseShadowsocks } from './protocols/shadowsocksParser.js';
import { parseSsr } from './protocols/ssrParser.js';
import { parseVmess } from './protocols/vmessParser.js';
import { parseVless } from './protocols/vlessParser.js';
import { parseHysteria2 } from './protocols/hysteria2Parser.js';
import { parseHysteria } from './protocols/hysteriaParser.js';
import { parseTrojan } from './protocols/trojanParser.js';
import { parseTuic } from './protocols/tuicParser.js';
import { parseAnytls } from './protocols/anytlsParser.js';
import { parseSocks } from './protocols/socksParser.js';
import { parseHttpProxy } from './protocols/httpProxyParser.js';
import { parseWireguard } from './protocols/wireguardParser.js';
import { parseSnell } from './protocols/snellParser.js';
import { fetchSubscription } from './subscription/httpSubscriptionFetcher.js';

const protocolParsers = {
    ss: parseShadowsocks,
    ssr: parseSsr,
    vmess: parseVmess,
    vless: parseVless,
    hysteria: parseHysteria,
    hysteria2: parseHysteria2,
    hy2: parseHysteria2,
    http: fetchSubscription,
    https: fetchSubscription,
    'http-proxy': parseHttpProxy,
    'https-proxy': parseHttpProxy,
    'http+tls': parseHttpProxy,
    socks: parseSocks,
    socks5: parseSocks,
    socks5h: parseSocks,
    trojan: parseTrojan,
    tuic: parseTuic,
    anytls: parseAnytls,
    wireguard: parseWireguard,
    wg: parseWireguard,
    snell: parseSnell
};

export const SUPPORTED_NODE_SCHEMES = Object.keys(protocolParsers).filter(
    scheme => scheme !== 'http' && scheme !== 'https'
);

export class ProxyParser {
    static async parse(url, userAgent) {
        if (!url || typeof url !== 'string') {
            return undefined;
        }
        const trimmed = url.trim();
        const schemeEnd = trimmed.indexOf('://');
        if (schemeEnd === -1) {
            return undefined;
        }
        const type = trimmed.slice(0, schemeEnd).toLowerCase();
        const parser = protocolParsers[type];
        if (!parser) {
            return undefined;
        }
        return parser(trimmed, userAgent);
    }
}
