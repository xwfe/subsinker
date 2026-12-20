import { parseEchParam, parseXhttpTransportFromParams } from './parsers/protocols/vlessXhttp.js';

const PATH_LENGTH = 7;
const FNV_32_OFFSET_BASIS = 0x811c9dc5;
const FNV_32_PRIME = 0x01000193;

// 自定义的字符串前缀检查函数
export function checkStartsWith(str, prefix) {
	if (str === undefined || str === null || prefix === undefined || prefix === null) {
		return false;
	}
	str = String(str);
	prefix = String(prefix);
	return str.slice(0, prefix.length) === prefix;
}


// Base64 编码函数
export function encodeBase64(input) {
	const encoder = new TextEncoder();
	const utf8Array = encoder.encode(input);
	let binaryString = '';
	for (const byte of utf8Array) {
		binaryString += String.fromCharCode(byte);
	}
	return base64FromBinary(binaryString);
}

// Base64 解码函数
export function decodeBase64(input) {
	const binaryString = base64ToBinary(input);
	const bytes = new Uint8Array(binaryString.length);
	for (let i = 0; i < binaryString.length; i++) {
		bytes[i] = binaryString.charCodeAt(i);
	}
	const decoder = new TextDecoder();
	return decoder.decode(bytes);
}

// 将二进制字符串转换为 Base64（编码）
export function base64FromBinary(binaryString) {
	const base64Chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
	let base64String = '';
	let padding = '';

	const remainder = binaryString.length % 3;
	if (remainder > 0) {
		padding = '='.repeat(3 - remainder);
		binaryString += '\0'.repeat(3 - remainder);
	}

	for (let i = 0; i < binaryString.length; i += 3) {
		const bytes = [
			binaryString.charCodeAt(i),
			binaryString.charCodeAt(i + 1),
			binaryString.charCodeAt(i + 2)
		];
		const base64Index1 = bytes[0] >> 2;
		const base64Index2 = ((bytes[0] & 3) << 4) | (bytes[1] >> 4);
		const base64Index3 = ((bytes[1] & 15) << 2) | (bytes[2] >> 6);
		const base64Index4 = bytes[2] & 63;

		base64String += base64Chars[base64Index1] +
			base64Chars[base64Index2] +
			base64Chars[base64Index3] +
			base64Chars[base64Index4];
	}

	return base64String.slice(0, base64String.length - padding.length) + padding;
}

// 将 Base64 转换为二进制字符串（解码）
export function base64ToBinary(base64String) {
	const base64Chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
	let binaryString = '';
	base64String = base64String.replace(/=+$/, ''); // 去掉末尾的 '='

	for (let i = 0; i < base64String.length; i += 4) {
		const bytes = [
			base64Chars.indexOf(base64String[i]),
			base64Chars.indexOf(base64String[i + 1]),
			base64Chars.indexOf(base64String[i + 2]),
			base64Chars.indexOf(base64String[i + 3])
		];
		const byte1 = (bytes[0] << 2) | (bytes[1] >> 4);
		const byte2 = ((bytes[1] & 15) << 4) | (bytes[2] >> 2);
		const byte3 = ((bytes[2] & 3) << 6) | bytes[3];

		if (bytes[1] !== -1) binaryString += String.fromCharCode(byte1);
		if (bytes[2] !== -1) binaryString += String.fromCharCode(byte2);
		if (bytes[3] !== -1) binaryString += String.fromCharCode(byte3);
	}

	return binaryString;
}

export function tryDecodeSubscriptionLines(input, { decodeUriComponent = false } = {}) {
	if (typeof input !== 'string') {
		return input;
	}

	const trimmed = input.trim();
	if (trimmed === '') {
		return trimmed;
	}

	const splitIfMultiple = (value) => {
		if (typeof value !== 'string') {
			return value;
		}

		const normalized = value.replace(/\r\n/g, '\n');
		const segments = normalized
			.split('\n')
			.map(segment => segment.trim())
			.filter(segment => segment !== '');

		if (segments.length > 1 && segments.some(segment => segment.includes('://'))) {
			return segments;
		}

		return normalized.trim();
	};

	const directResult = splitIfMultiple(trimmed);
	if (Array.isArray(directResult)) {
		return directResult;
	}
	if (typeof directResult === 'string' && directResult.includes('://')) {
		return directResult;
	}

	try {
		let decoded = decodeBase64(trimmed);
		if (decodeUriComponent && decoded.includes('%')) {
			const hasProtocolScheme = decoded.includes('://');
			if (!hasProtocolScheme) {
				try {
					decoded = decodeURIComponent(decoded);
				} catch (_) {
					// ignore URI decode errors and fall back to the decoded string
				}
			}
		}

		const decodedResult = splitIfMultiple(decoded);
		if (Array.isArray(decodedResult)) {
			return decodedResult;
		}
		if (typeof decodedResult === 'string' && decodedResult.includes('://')) {
			return decodedResult;
		}
	} catch (_) {
		// ignore decoding errors and return the original trimmed input
	}

	return trimmed;
}

export function groupProxiesByCountry(proxies, { getName } = {}) {
	const extractor = typeof getName === 'function'
		? getName
		: (proxy) => {
			if (proxy == null) return undefined;
			if (typeof proxy === 'string') {
				return proxy;
			}
			if (typeof proxy === 'object') {
				return proxy.name ?? proxy.tag ?? proxy.id ?? proxy.ps;
			}
			return undefined;
		};

	const normalizeName = (value) => {
		if (typeof value !== 'string') {
			return undefined;
		}
		const trimmed = value.trim();
		if (!trimmed) {
			return undefined;
		}
		const eqIndex = trimmed.indexOf('=');
		if (eqIndex > -1) {
			const beforeEq = trimmed.slice(0, eqIndex).trim();
			if (beforeEq) {
				return beforeEq;
			}
		}
		return trimmed;
	};

	const grouped = {};
	if (!Array.isArray(proxies) || proxies.length === 0) {
		return grouped;
	}

	proxies.forEach(proxy => {
		const rawName = extractor(proxy);
		const proxyName = normalizeName(rawName);
		if (!proxyName) {
			return;
		}
		const countryInfo = parseCountryFromNodeName(proxyName);
		if (!countryInfo) {
			return;
		}
		const { name } = countryInfo;
		if (!grouped[name]) {
			grouped[name] = { ...countryInfo, proxies: [] };
		}
		grouped[name].proxies.push(proxyName);
	});

	return grouped;
}

export function createStableProviderName(url) {
	if (typeof url !== 'string' || url.trim() === '') {
		throw new Error('Provider URL must be a non-empty string');
	}

	const normalizedUrl = url.trim();
	let hash = FNV_32_OFFSET_BASIS;
	for (let i = 0; i < normalizedUrl.length; i++) {
		hash ^= normalizedUrl.charCodeAt(i);
		hash = Math.imul(hash, FNV_32_PRIME);
	}

	return `_auto_provider_${(hash >>> 0).toString(36)}`;
}

export function deepCopy(obj) {
	if (obj === null || typeof obj !== 'object') {
		return obj;
	}
	if (Array.isArray(obj)) {
		return obj.map(item => deepCopy(item));
	}
	const newObj = {};
	for (const key in obj) {
		if (Object.prototype.hasOwnProperty.call(obj, key)) {
			newObj[key] = deepCopy(obj[key]);
		}
	}
	return newObj;
}

export function generateWebPath(length = PATH_LENGTH) {
	const characters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'
	let result = ''
	for (let i = 0; i < length; i++) {
		result += characters.charAt(Math.floor(Math.random() * characters.length))
	}
	return result
}

export function parseServerInfo(serverInfo) {
	if (!serverInfo || typeof serverInfo !== 'string') {
		return { host: null, port: null };
	}
	let host, port;
	if (serverInfo.startsWith('[')) {
		const closeBracketIndex = serverInfo.indexOf(']');
		host = serverInfo.slice(1, closeBracketIndex);
		port = serverInfo.slice(closeBracketIndex + 2); // +2 to skip ']:'
	} else {
		const lastColonIndex = serverInfo.lastIndexOf(':');
		host = serverInfo.slice(0, lastColonIndex);
		port = serverInfo.slice(lastColonIndex + 1);
	}
	return { host, port: parseInt(port) };
}

export function parseUrlParams(url) {
	const rest = url.slice(url.indexOf('://') + 3);
	// A fragment is independent of the optional query string.
	const [addressAndParams, ...fragmentParts] = rest.split('#');
	const [addressPart, ...remainingParts] = addressAndParams.split('?');
	const paramsPart = remainingParts.join('?');

	const searchParams = new URLSearchParams(paramsPart);
	const params = Object.fromEntries(searchParams.entries());

	let name = fragmentParts.length > 0 ? fragmentParts.join('#') : '';
	try {
		name = decodeURIComponent(name);
	} catch (error) { };

	return { addressPart, params, name };
}

export function createTlsConfig(params) {
	let tls = { enabled: false };
	if (params.security && params.security !== 'none') {
		const rawInsecure = params?.allowInsecure ?? params?.insecure ?? params?.allow_insecure;
		const parsedInsecure = parseBool(rawInsecure);
		const alpn = parseArray(params.alpn);
		tls = {
			enabled: true,
			server_name: params.sni || params.host,
			insecure: parsedInsecure !== undefined ? parsedInsecure : Boolean(rawInsecure),
			...(alpn && alpn.length > 0 ? { alpn } : {})
		};
		if (params.fp) {
			tls.utls = {
				enabled: true,
				fingerprint: params.fp
			};
		} else if (params.security === 'reality') {
			tls.utls = {
				enabled: true,
				fingerprint: 'chrome'
			};
		}
		if (params.security === 'reality') {
			tls.reality = {
				enabled: true,
				public_key: params.pbk,
				short_id: params.sid,
				...(params.spx ? { spider_x: params.spx } : {}),
				...(params.pqv ? { mldsa65_verify: params.pqv } : {})
			};
		}
		if (params.ech) {
			const ech = parseEchParam(params.ech);
			if (ech) {
				tls.ech = ech;
			}
		}
	}
	return tls;
}

export function createTransportConfig(params) {
	const rawType = typeof params.type === 'string' ? params.type.trim().toLowerCase() : params.type;
	if (rawType === 'xhttp' || rawType === 'splithttp') {
		return parseXhttpTransportFromParams(params);
	}
	if (rawType === 'h2') {
		return {
			type: 'h2',
			path: params.path ?? undefined,
			...(params.host ? { host: parseArray(params.host) } : {})
		};
	}
	if (rawType === 'httpupgrade') {
		return {
			type: 'httpupgrade',
			path: params.path ?? undefined,
			...(params.host ? { host: params.host } : {})
		};
	}
	return {
		type: rawType || params.type,
		path: params.path ?? undefined,
		...(params.host && { 'headers': { 'host': params.host } }),
		...(rawType === 'grpc' && {
			service_name: params.serviceName ?? undefined,
		})
	};
}

// Parse boolean value from various formats
export function parseBool(value, fallback = undefined) {
	if (value === undefined || value === null) return fallback;
	if (typeof value === 'boolean') return value;
	const lowered = String(value).trim().toLowerCase();
	if (lowered === 'true' || lowered === '1') return true;
	if (lowered === 'false' || lowered === '0') return false;
	return fallback;
}

// Coerce YAML boolean or quoted "true"/"false" string without touching numeric/string IDs
export function coerceYamlBool(value, fallback = undefined) {
	if (typeof value === 'boolean') return value;
	if (typeof value === 'string') {
		const lowered = value.trim().toLowerCase();
		if (lowered === 'true') return true;
		if (lowered === 'false') return false;
	}
	return fallback;
}

// Parse number value safely
export function parseMaybeNumber(value) {
	if (value === undefined || value === null) return undefined;
	const num = Number(value);
	return Number.isNaN(num) ? undefined : num;
}

// Parse comma-separated string to array
export function parseArray(value) {
	if (!value) return undefined;
	if (Array.isArray(value)) return value;
	return String(value)
		.split(',')
		.map(entry => entry.trim())
		.filter(entry => entry.length > 0);
}

export const COUNTRY_DATA = {
	'HK': { name: 'Hong Kong', zhName: '香港', emoji: '🇭🇰', aliases: ['香港', 'Hong Kong', 'HK'] },
	'TW': { name: 'Taiwan', zhName: '台湾', emoji: '🇹🇼', aliases: ['台湾', 'Taiwan', 'TW'] },
	'JP': { name: 'Japan', zhName: '日本', emoji: '🇯🇵', aliases: ['日本', 'Japan', 'JP'] },
	'KR': { name: 'Korea', zhName: '韩国', emoji: '🇰🇷', aliases: ['韩国', 'Korea', 'KR'] },
	'SG': { name: 'Singapore', zhName: '新加坡', emoji: '🇸🇬', aliases: ['新加坡', 'Singapore', 'SG'] },
	'US': { name: 'United States', zhName: '美国', emoji: '🇺🇸', aliases: ['美国', 'United States', 'US'] },
	'GB': { name: 'United Kingdom', zhName: '英国', emoji: '🇬🇧', aliases: ['英国', 'United Kingdom', 'UK', 'GB'] },
	'DE': { name: 'Germany', zhName: '德国', emoji: '🇩🇪', aliases: ['德国', 'Germany'] },
	'FR': { name: 'France', zhName: '法国', emoji: '🇫🇷', aliases: ['法国', 'France'] },
	'RU': { name: 'Russia', zhName: '俄罗斯', emoji: '🇷🇺', aliases: ['俄罗斯', 'Russia'] },
	'CA': { name: 'Canada', zhName: '加拿大', emoji: '🇨🇦', aliases: ['加拿大', 'Canada'] },
	'AU': { name: 'Australia', zhName: '澳大利亚', emoji: '🇦🇺', aliases: ['澳大利亚', 'Australia'] },
	'IN': { name: 'India', zhName: '印度', emoji: '🇮🇳', aliases: ['印度', 'India'] },
	'BR': { name: 'Brazil', zhName: '巴西', emoji: '🇧🇷', aliases: ['巴西', 'Brazil'] },
	'ZA': { name: 'South Africa', zhName: '南非', emoji: '🇿🇦', aliases: ['南非', 'South Africa'] },
	'AR': { name: 'Argentina', zhName: '阿根廷', emoji: '🇦🇷', aliases: ['阿根廷', 'Argentina'] },
	'TR': { name: 'Turkey', zhName: '土耳其', emoji: '🇹🇷', aliases: ['土耳其', 'Turkey'] },
	'NL': { name: 'Netherlands', zhName: '荷兰', emoji: '🇳🇱', aliases: ['荷兰', 'Netherlands'] },
	'CH': { name: 'Switzerland', zhName: '瑞士', emoji: '🇨🇭', aliases: ['瑞士', 'Switzerland'] },
	'SE': { name: 'Sweden', zhName: '瑞典', emoji: '🇸🇪', aliases: ['瑞典', 'Sweden'] },
	'IT': { name: 'Italy', zhName: '意大利', emoji: '🇮🇹', aliases: ['意大利', 'Italy'] },
	'ES': { name: 'Spain', zhName: '西班牙', emoji: '🇪🇸', aliases: ['西班牙', 'Spain'] },
	'IE': { name: 'Ireland', zhName: '爱尔兰', emoji: '🇮🇪', aliases: ['爱尔兰', 'Ireland'] },
	'MY': { name: 'Malaysia', zhName: '马来西亚', emoji: '🇲🇾', aliases: ['马来西亚', 'Malaysia'] },
	'TH': { name: 'Thailand', zhName: '泰国', emoji: '🇹🇭', aliases: ['泰国', 'Thailand'] },
	'VN': { name: 'Vietnam', zhName: '越南', emoji: '🇻🇳', aliases: ['越南', 'Vietnam'] },
	'PH': { name: 'Philippines', zhName: '菲律宾', emoji: '🇵🇭', aliases: ['菲律宾', 'Philippines'] },
	'ID': { name: 'Indonesia', zhName: '印度尼西亚', emoji: '🇮🇩', aliases: ['印度尼西亚', 'Indonesia'] },
	'NZ': { name: 'New Zealand', zhName: '新西兰', emoji: '🇳🇿', aliases: ['新西兰', 'New Zealand'] },
	'AE': { name: 'United Arab Emirates', zhName: '阿联酋', emoji: '🇦🇪', aliases: ['阿联酋', 'United Arab Emirates'] },
};

const { COMPILED_COUNTRY_REGEX, COMPILED_COUNTRY_LOOKUP } = (() => {
	const allEntries = Object.entries(COUNTRY_DATA).flatMap(([code, c]) => {
		const tokens = c.emoji ? [...c.aliases, c.emoji] : c.aliases;
		return tokens.map(alias => ({
			code,
			alias,
			escaped: alias.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&')
		}));
	});
	allEntries.sort((a, b) => b.alias.length - a.alias.length);

	const lookup = new Map();
	for (const entry of allEntries) {
		const key = entry.alias.toLowerCase();
		if (!lookup.has(key)) {
			lookup.set(key, { code: entry.code, ...COUNTRY_DATA[entry.code] });
		}
	}

	const patterns = allEntries.map(({ alias, escaped }) => {
		if (alias.length <= 3 && /^[A-Za-z]+$/.test(alias)) {
			return `\\b${escaped}\\b`;
		}
		return escaped;
	});

	return {
		COMPILED_COUNTRY_REGEX: new RegExp(patterns.join('|'), 'i'),
		COMPILED_COUNTRY_LOOKUP: lookup
	};
})();

const COUNTRY_NAME_CACHE = new Map();
const COUNTRY_NAME_CACHE_MAX = 2048;

export function parseCountryFromNodeName(nodeName) {
	if (!nodeName || typeof nodeName !== 'string') return null;
	if (COUNTRY_NAME_CACHE.has(nodeName)) {
		return COUNTRY_NAME_CACHE.get(nodeName);
	}
	const match = nodeName.match(COMPILED_COUNTRY_REGEX);
	const resolved = match ? (COMPILED_COUNTRY_LOOKUP.get(match[0].toLowerCase()) || null) : null;
	if (COUNTRY_NAME_CACHE.size >= COUNTRY_NAME_CACHE_MAX) {
		const oldest = COUNTRY_NAME_CACHE.keys().next().value;
		if (oldest !== undefined) COUNTRY_NAME_CACHE.delete(oldest);
	}
	COUNTRY_NAME_CACHE.set(nodeName, resolved);
	return resolved;
}

// Build a mihomo proxy-group `filter` regex matching node names of one country.
// Mirrors the classification patterns in parseCountryFromNodeName (same escaping
// and \b rules) so runtime filtering agrees with build-time grouping; the flag
// emoji is added because mihomo filters raw names, which often carry it.
export function buildCountryNameFilter({ emoji, aliases } = {}) {
	const patterns = (aliases || []).map(alias => {
		const escaped = alias.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&');
		if (alias.length <= 3 && /^[A-Za-z]+$/.test(alias)) {
			return `\\b${escaped}\\b`;
		}
		return escaped;
	});
	if (emoji) {
		patterns.push(emoji);
	}
	if (patterns.length === 0) {
		return null;
	}
	return `(?i)${patterns.join('|')}`;
}
