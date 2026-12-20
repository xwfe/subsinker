const HTTPS_SCHEME = ['https:', '//'].join('');

const REUSE_FIELD_PAIRS = [
    ['maxConcurrency', 'max-concurrency'],
    ['maxConnections', 'max-connections'],
    ['cMaxReuseTimes', 'c-max-reuse-times'],
    ['hMaxRequestTimes', 'h-max-request-times'],
    ['hMaxReusableSecs', 'h-max-reusable-secs'],
    ['hKeepAlivePeriod', 'h-keep-alive-period']
];

const XHTTP_SCALAR_PAIRS = [
    ['noGRPCHeader', 'no-grpc-header'],
    ['noSSEHeader', 'no-sse-header'],
    ['xPaddingBytes', 'x-padding-bytes'],
    ['xPaddingObfsMode', 'x-padding-obfs-mode'],
    ['xPaddingKey', 'x-padding-key'],
    ['xPaddingHeader', 'x-padding-header'],
    ['xPaddingPlacement', 'x-padding-placement'],
    ['xPaddingMethod', 'x-padding-method'],
    ['uplinkHTTPMethod', 'uplink-http-method'],
    ['sessionPlacement', 'session-placement', ['sessionIDPlacement']],
    ['sessionKey', 'session-key', ['sessionIDKey']],
    ['sessionIDTable', 'session-table'],
    ['sessionIDLength', 'session-length'],
    ['seqPlacement', 'seq-placement'],
    ['seqKey', 'seq-key'],
    ['uplinkDataPlacement', 'uplink-data-placement'],
    ['uplinkDataKey', 'uplink-data-key'],
    ['uplinkChunkSize', 'uplink-chunk-size'],
    ['scMaxEachPostBytes', 'sc-max-each-post-bytes'],
    ['scMinPostsIntervalMs', 'sc-min-posts-interval-ms'],
    ['scMaxBufferedPosts', 'sc-max-buffered-posts'],
    ['scStreamUpServerSecs', 'sc-stream-up-server-secs']
];

function isNonEmptyObject(val) {
    return Boolean(val && typeof val === 'object' && !Array.isArray(val) && Object.keys(val).length > 0);
}

/**
 * Parse VLESS / Trojan URL `ech` query parameter into internal `tls.ech` state.
 * Preserves raw URL token for 100% lossless round-trip while extracting Mihomo fields.
 */
export function parseEchParam(echRaw) {
    if (typeof echRaw !== 'string') return undefined;
    const trimmed = echRaw.trim();
    if (!trimmed) return undefined;

    const schemeIdx = trimmed.indexOf('://');
    if (schemeIdx >= 0) {
        const beforeScheme = trimmed.slice(0, schemeIdx);
        const plusIdx = beforeScheme.indexOf('+');
        const queryServerName = plusIdx > 0 ? beforeScheme.slice(0, plusIdx).trim() : '';
        return {
            enabled: true,
            ...(queryServerName ? { query_server_name: queryServerName } : {}),
            raw: trimmed
        };
    }

    return {
        enabled: true,
        config: trimmed,
        raw: trimmed
    };
}

/**
 * Convert Mihomo `ech-opts` YAML block to internal `tls.ech`.
 */
export function parseClashEchOpts(echOpts, coerceBool = (v, fb) => (typeof v === 'boolean' ? v : fb)) {
    if (!echOpts || typeof echOpts !== 'object') return undefined;
    const hasPayload = Boolean(echOpts.config || echOpts['query-server-name']);
    const enabled = coerceBool(echOpts.enable, hasPayload);
    if (!enabled) return undefined;

    return {
        enabled: true,
        ...(echOpts.config ? { config: String(echOpts.config) } : {}),
        ...(echOpts['query-server-name'] ? { query_server_name: String(echOpts['query-server-name']) } : {})
    };
}

/**
 * Build Mihomo `ech-opts` YAML block from internal `tls.ech`.
 */
export function buildClashEchOpts(ech) {
    if (!ech || !ech.enabled) return undefined;
    return {
        enable: true,
        ...(ech.config ? { config: ech.config } : {}),
        ...(ech.query_server_name ? { 'query-server-name': ech.query_server_name } : {})
    };
}

/**
 * Serialize internal `tls.ech` back to VLESS / Trojan URL `ech` query value.
 */
export function serializeEchParam(ech) {
    if (!ech || !ech.enabled) return undefined;
    if (ech.raw) return ech.raw;
    if (ech.config) return ech.config;
    if (ech.query_server_name) {
        return `${ech.query_server_name}+${HTTPS_SCHEME}cloudflare-dns.com/dns-query`;
    }
    return `${HTTPS_SCHEME}cloudflare-dns.com/dns-query`;
}

function convertReuseExtraToClash(xmux) {
    if (!isNonEmptyObject(xmux)) return undefined;
    const out = {};
    const consumed = new Set();
    for (const [camel, kebab] of REUSE_FIELD_PAIRS) {
        if (xmux[camel] !== undefined) {
            out[kebab] = xmux[camel];
            consumed.add(camel);
        } else if (xmux[kebab] !== undefined) {
            out[kebab] = xmux[kebab];
            consumed.add(kebab);
        }
    }
    for (const [k, v] of Object.entries(xmux)) {
        if (!consumed.has(k) && v !== undefined) out[k] = v;
    }
    return Object.keys(out).length > 0 ? out : undefined;
}

function convertReuseClashToExtra(reuse) {
    if (!isNonEmptyObject(reuse)) return undefined;
    const out = {};
    const consumed = new Set();
    for (const [camel, kebab] of REUSE_FIELD_PAIRS) {
        if (reuse[kebab] !== undefined) {
            out[camel] = reuse[kebab];
            consumed.add(kebab);
        } else if (reuse[camel] !== undefined) {
            out[camel] = reuse[camel];
            consumed.add(camel);
        }
    }
    for (const [k, v] of Object.entries(reuse)) {
        if (!consumed.has(k) && v !== undefined) out[k] = v;
    }
    return Object.keys(out).length > 0 ? out : undefined;
}

function convertRealityExtraToClash(reality) {
    if (!isNonEmptyObject(reality)) return undefined;
    const out = {};
    const pk = reality.publicKey ?? reality['public-key'];
    const sid = reality.shortId ?? reality['short-id'];
    const spx = reality.spiderX ?? reality['spider-x'];
    const pqv = reality.mldsa65Verify ?? reality['mldsa65-verify'];
    if (pk !== undefined) out['public-key'] = pk;
    if (sid !== undefined) out['short-id'] = sid;
    if (spx !== undefined) out['spider-x'] = spx;
    if (pqv !== undefined) out['mldsa65-verify'] = pqv;
    return Object.keys(out).length > 0 ? out : undefined;
}

function convertRealityClashToExtra(reality) {
    if (!isNonEmptyObject(reality)) return undefined;
    const out = {};
    if (reality['public-key'] !== undefined) out.publicKey = reality['public-key'];
    if (reality['short-id'] !== undefined) out.shortId = reality['short-id'];
    if (reality['spider-x'] !== undefined) out.spiderX = reality['spider-x'];
    if (reality['mldsa65-verify'] !== undefined) out.mldsa65Verify = reality['mldsa65-verify'];
    return Object.keys(out).length > 0 ? out : undefined;
}

function convertEchExtraToClash(ech) {
    if (!isNonEmptyObject(ech)) return undefined;
    const out = {};
    if (ech.enable !== undefined) out.enable = Boolean(ech.enable);
    if (ech.config !== undefined) out.config = ech.config;
    const qsn = ech.queryServerName ?? ech['query-server-name'];
    if (qsn !== undefined) out['query-server-name'] = qsn;
    if (out.enable === undefined && (out.config || out['query-server-name'])) {
        out.enable = true;
    }
    return Object.keys(out).length > 0 ? out : undefined;
}

function convertEchClashToExtra(ech) {
    if (!isNonEmptyObject(ech)) return undefined;
    const out = {};
    if (ech.enable !== undefined) out.enable = Boolean(ech.enable);
    if (ech.config !== undefined) out.config = ech.config;
    const qsn = ech['query-server-name'] ?? ech.queryServerName;
    if (qsn !== undefined) out.queryServerName = qsn;
    return Object.keys(out).length > 0 ? out : undefined;
}

function convertDownloadExtraToClash(dl) {
    if (!isNonEmptyObject(dl)) return undefined;
    const out = {};
    const nestedXhttp = isNonEmptyObject(dl.xhttpSettings) ? dl.xhttpSettings : {};
    const tlsSettings = isNonEmptyObject(dl.tlsSettings) ? dl.tlsSettings : {};
    const realitySettings = isNonEmptyObject(dl.realitySettings) ? dl.realitySettings : null;

    const path = dl.path ?? nestedXhttp.path;
    const host = dl.host ?? nestedXhttp.host;
    const headers = dl.headers ?? nestedXhttp.headers;
    if (path !== undefined) out.path = path;
    if (host !== undefined) out.host = host;
    if (isNonEmptyObject(headers)) out.headers = headers;

    for (const [camel, kebab, aliases = []] of XHTTP_SCALAR_PAIRS) {
        const val = dl[camel] ?? nestedXhttp[camel] ?? aliases.map(a => dl[a] ?? nestedXhttp[a]).find(v => v !== undefined) ?? dl[kebab];
        if (val !== undefined) out[kebab] = val;
    }

    const reuse = convertReuseExtraToClash(dl.xmux ?? nestedXhttp.xmux ?? dl['reuse-settings']);
    if (reuse) out['reuse-settings'] = reuse;

    const server = dl.server ?? dl.address;
    if (server !== undefined) out.server = server;
    if (dl.port !== undefined) out.port = Number(dl.port) || dl.port;

    const security = typeof dl.security === 'string' ? dl.security.toLowerCase() : '';
    const tlsEnabled = dl.tls !== undefined ? Boolean(dl.tls) : (security === 'tls' || security === 'reality' ? true : undefined);
    if (tlsEnabled !== undefined) out.tls = tlsEnabled;

    const alpn = dl.alpn ?? tlsSettings.alpn;
    if (alpn !== undefined) out.alpn = alpn;

    const skipVerify = dl.skipCertVerify ?? dl['skip-cert-verify'] ?? tlsSettings.allowInsecure;
    if (skipVerify !== undefined) out['skip-cert-verify'] = Boolean(skipVerify);

    const sni = dl.servername ?? dl.serverName ?? tlsSettings.serverName ?? realitySettings?.serverName;
    if (sni !== undefined) out.servername = sni;

    const fp = dl.clientFingerprint ?? dl['client-fingerprint'] ?? tlsSettings.fingerprint ?? realitySettings?.fingerprint;
    if (fp !== undefined) out['client-fingerprint'] = fp;

    const realityOpts = convertRealityExtraToClash(dl.realityOpts ?? dl['reality-opts'] ?? realitySettings);
    if (realityOpts) out['reality-opts'] = realityOpts;

    let echOpts = convertEchExtraToClash(dl.echOpts ?? dl['ech-opts']);
    if (!echOpts && tlsSettings.echConfigList) {
        const parsed = parseEchParam(String(tlsSettings.echConfigList));
        echOpts = buildClashEchOpts(parsed);
    }
    if (echOpts) out['ech-opts'] = echOpts;

    return Object.keys(out).length > 0 ? out : undefined;
}

function convertDownloadClashToExtra(dl) {
    if (!isNonEmptyObject(dl)) return undefined;
    const out = {};
    if (dl.path !== undefined) out.path = dl.path;
    if (dl.host !== undefined) out.host = dl.host;
    if (isNonEmptyObject(dl.headers)) out.headers = dl.headers;

    for (const [camel, kebab] of XHTTP_SCALAR_PAIRS) {
        if (dl[kebab] !== undefined) out[camel] = dl[kebab];
        else if (dl[camel] !== undefined) out[camel] = dl[camel];
    }

    const xmux = convertReuseClashToExtra(dl['reuse-settings'] ?? dl.xmux);
    if (xmux) out.xmux = xmux;

    if (dl.server !== undefined) out.server = dl.server;
    if (dl.port !== undefined) out.port = dl.port;
    if (dl.tls !== undefined) out.tls = Boolean(dl.tls);
    if (dl.alpn !== undefined) out.alpn = dl.alpn;
    if (dl['skip-cert-verify'] !== undefined) out.skipCertVerify = Boolean(dl['skip-cert-verify']);
    if (dl.servername !== undefined) out.servername = dl.servername;
    if (dl['client-fingerprint'] !== undefined) out.clientFingerprint = dl['client-fingerprint'];

    const realityOpts = convertRealityClashToExtra(dl['reality-opts'] ?? dl.realityOpts);
    if (realityOpts) out.realityOpts = realityOpts;

    const echOpts = convertEchClashToExtra(dl['ech-opts'] ?? dl.echOpts);
    if (echOpts) out.echOpts = echOpts;

    return Object.keys(out).length > 0 ? out : undefined;
}

export function convertExtraObjectToClashXhttpOpts(extraObj) {
    if (!isNonEmptyObject(extraObj)) return {};
    const out = {};
    const consumed = new Set(['path', 'host', 'mode', 'xmux', 'reuse-settings', 'downloadSettings', 'download-settings', 'headers']);

    if (extraObj.path !== undefined) out.path = extraObj.path;
    if (extraObj.host !== undefined) out.host = extraObj.host;
    if (extraObj.mode !== undefined) out.mode = extraObj.mode;
    if (isNonEmptyObject(extraObj.headers)) out.headers = extraObj.headers;

    for (const [camel, kebab, aliases = []] of XHTTP_SCALAR_PAIRS) {
        consumed.add(camel);
        consumed.add(kebab);
        aliases.forEach(a => consumed.add(a));
        const val = extraObj[camel] ?? aliases.map(a => extraObj[a]).find(v => v !== undefined) ?? extraObj[kebab];
        if (val !== undefined) out[kebab] = val;
    }

    const reuse = convertReuseExtraToClash(extraObj.xmux ?? extraObj['reuse-settings']);
    if (reuse) out['reuse-settings'] = reuse;

    const dl = convertDownloadExtraToClash(extraObj.downloadSettings ?? extraObj['download-settings']);
    if (dl) out['download-settings'] = dl;

    for (const [k, v] of Object.entries(extraObj)) {
        if (!consumed.has(k) && v !== undefined) {
            out[k] = v;
        }
    }
    return out;
}

export function convertClashXhttpOptsToExtraObject(xhttpOpts) {
    if (!isNonEmptyObject(xhttpOpts)) return {};
    const out = {};
    const consumed = new Set(['path', 'host', 'mode', 'xmux', 'reuse-settings', 'downloadSettings', 'download-settings', 'headers']);

    if (isNonEmptyObject(xhttpOpts.headers)) {
        out.headers = xhttpOpts.headers;
    }

    for (const [camel, kebab, aliases = []] of XHTTP_SCALAR_PAIRS) {
        consumed.add(camel);
        consumed.add(kebab);
        aliases.forEach(a => consumed.add(a));
        const val = xhttpOpts[kebab] ?? xhttpOpts[camel];
        if (val !== undefined) out[camel] = val;
    }

    const xmux = convertReuseClashToExtra(xhttpOpts['reuse-settings'] ?? xhttpOpts.xmux);
    if (xmux) out.xmux = xmux;

    const dl = convertDownloadClashToExtra(xhttpOpts['download-settings'] ?? xhttpOpts.downloadSettings);
    if (dl) out.downloadSettings = dl;

    for (const [k, v] of Object.entries(xhttpOpts)) {
        if (!consumed.has(k) && v !== undefined) {
            out[k] = v;
        }
    }
    return out;
}

/**
 * Parse VLESS `type=xhttp` (or `type=splithttp`) URL query params into internal transport config.
 */
export function parseXhttpTransportFromParams(params = {}) {
    let extraParsed = null;
    if (typeof params.extra === 'string' && params.extra.trim()) {
        try {
            const candidate = JSON.parse(params.extra.trim());
            if (candidate && typeof candidate === 'object' && !Array.isArray(candidate)) {
                extraParsed = candidate;
            }
        } catch {
            extraParsed = null;
        }
    }

    const mappedOpts = extraParsed ? convertExtraObjectToClashXhttpOpts(extraParsed) : {};
    const path = params.path ?? mappedOpts.path ?? undefined;
    const host = params.host ?? mappedOpts.host ?? undefined;
    const mode = params.mode ?? mappedOpts.mode ?? undefined;
    delete mappedOpts.path;
    delete mappedOpts.host;
    delete mappedOpts.mode;

    const headers = isNonEmptyObject(mappedOpts.headers) ? mappedOpts.headers : undefined;
    delete mappedOpts.headers;

    return {
        type: 'xhttp',
        ...(path !== undefined ? { path } : {}),
        ...(host !== undefined ? { host } : {}),
        ...(mode !== undefined ? { mode } : {}),
        ...(headers ? { headers } : {}),
        ...(Object.keys(mappedOpts).length > 0 ? { xhttp_opts: mappedOpts } : {})
    };
}

/**
 * Parse Mihomo `xhttp-opts` block from Clash YAML into internal transport config.
 */
export function parseClashXhttpOpts(xhttpOpts = {}) {
    if (!xhttpOpts || typeof xhttpOpts !== 'object') {
        return { type: 'xhttp' };
    }
    const { path, host, mode, headers, ...rest } = xhttpOpts;
    const normalizedRest = convertExtraObjectToClashXhttpOpts(rest);
    return {
        type: 'xhttp',
        ...(path !== undefined ? { path } : {}),
        ...(host !== undefined ? { host } : {}),
        ...(mode !== undefined ? { mode } : {}),
        ...(isNonEmptyObject(headers) ? { headers } : {}),
        ...(Object.keys(normalizedRest).length > 0 ? { xhttp_opts: normalizedRest } : {})
    };
}

/**
 * Build Mihomo `xhttp-opts` YAML block from internal transport config.
 */
export function buildClashXhttpOpts(transport = {}) {
    if (!transport || transport.type !== 'xhttp') return undefined;
    const out = {
        ...(transport.path !== undefined ? { path: transport.path } : {}),
        ...(transport.host !== undefined ? { host: transport.host } : {}),
        ...(transport.mode !== undefined ? { mode: transport.mode } : {}),
        ...(isNonEmptyObject(transport.headers) ? { headers: transport.headers } : {}),
        ...(isNonEmptyObject(transport.xhttp_opts) ? transport.xhttp_opts : {})
    };
    return Object.keys(out).length > 0 ? out : {};
}

/**
 * Serialize extra XHTTP options (excluding top-level `path`, `host`, `mode`) back to compact JSON
 * for `vless://...?type=xhttp&...&extra=<json>`.
 */
export function serializeXhttpExtraJson(transport = {}) {
    if (!transport || transport.type !== 'xhttp') return undefined;
    const merged = {
        ...(isNonEmptyObject(transport.headers) ? { headers: transport.headers } : {}),
        ...(isNonEmptyObject(transport.xhttp_opts) ? transport.xhttp_opts : {})
    };
    const extraObj = convertClashXhttpOptsToExtraObject(merged);
    if (!isNonEmptyObject(extraObj)) return undefined;
    return JSON.stringify(extraObj);
}
