import { buildClashProfile } from '../../profiles/inlineClash.js';
import { ServiceError } from '../../services/errors.js';
import { CODEMIRROR_BUNDLE_ETAG, CODEMIRROR_BUNDLE_JS } from '../../generated/codemirrorBundle.js';
import { CONVERTER_BUNDLE_ETAG, CONVERTER_BUNDLE_JS } from '../../generated/converterBundle.js';
import { detectClientTargetFromUserAgent, isRecognizedProxyClientUa } from '../../utils/clientDetector.js';
import {
    resolveExplicitUpstreamUa,
    shouldBlockNonClientRequest,
    parseBooleanFlag,
    getRequestHeader,
    requireShortLinkService,
    requireConfigStorage,
    handleError
} from './queryHelpers.js';

export function registerShortlinkAndAssetRoutes(app, { runtime, services }) {
    const shortenHandler = async (c) => {
        try {
            const input = c.req.method === 'POST' ? await c.req.json() : c.req.query();
            const { url, shortCode, revokeCode, forceRotate } = input || {};
            if (!url) {
                return c.text('Missing URL parameter', 400);
            }
            if (runtime.config.privateMode && shortCode !== undefined
                && (typeof shortCode !== 'string' || !/^[A-Za-z0-9_-]{24,128}$/.test(shortCode))) {
                return c.text('自定义订阅路径须为 24–128 位字母、数字、下划线或连字符，请使用随机值。', 400);
            }
            let parsedUrl;
            try {
                parsedUrl = new URL(url);
            } catch {
                return c.text('Invalid URL parameter', 400);
            }
            const queryString = parsedUrl.search;

            const clashMode = parsedUrl.searchParams.get('clash_mode');
            if (clashMode && clashMode !== 'custom' && clashMode !== 'standard') {
                const sp = parsedUrl.searchParams;
                const dedupeParam = sp.get('dedupe');
                // A failed refresh must not replace a working saved subscription.
                await buildClashProfile(sp.get('config'), clashMode, {
                    userAgent: resolveExplicitUpstreamUa(sp.get('ua')),
                    dedupe: dedupeParam === null ? true : !(dedupeParam === 'false' || dedupeParam === '0'),
                    filterInfoNodes: sp.get('filter_info_nodes') === 'true',
                    exclude: (sp.get('exclude') || '').trim(),
                    replace: sp.get('replace') || '',
                    rename: (sp.get('rename') || '').trim()
                });
            }

            const shortLinks = requireShortLinkService(services.shortLinks);
            const code = await shortLinks.createShortLink(queryString, shortCode, {
                revokeCode: typeof revokeCode === 'string' ? revokeCode.trim() : '',
                forceRotate: parseBooleanFlag(forceRotate)
            });
            return c.text(code);
        } catch (error) {
            if (error instanceof SyntaxError) return c.text('Invalid JSON', 400);
            return handleError(c, error, runtime.logger);
        }
    };

    app.post('/shorten-v2', shortenHandler);
    app.get('/shorten-v2', (c) => {
        if (runtime.config.privateMode) {
            c.header('Allow', 'POST');
            return c.text('请使用 POST 更新订阅。', 405);
        }
        return shortenHandler(c);
    });

    const redirectHandler = (prefix) => async (c) => {
        try {
            const code = c.req.param('code');
            const shortLinks = requireShortLinkService(services.shortLinks);
            const originalParam = await shortLinks.resolveShortCode(code);
            if (!originalParam) return c.text('Short URL not found', 404);

            const clientUa = getRequestHeader(c.req, 'User-Agent') || '';
            const storedParams = new URLSearchParams(originalParam.startsWith('?') ? originalParam.slice(1) : originalParam);
            if (parseBooleanFlag(storedParams.get('client_only')) && !isRecognizedProxyClientUa(clientUa)) {
                // Silent 404 disguise when non-client browsers or IM link-preview bots probe the shortlink
                return c.text('Not Found', 404, { 'Cache-Control': 'no-store' });
            }

            const isClashLegacyShort = prefix === 'clash-legacy';
            const resolvedPrefix = prefix === 'auto'
                ? detectClientTargetFromUserAgent(clientUa, 'clash')
                : (isClashLegacyShort ? 'clash' : prefix);
            const effectiveQuery = isClashLegacyShort
                ? `${originalParam}${originalParam.includes('?') ? '&' : '?'}clash_kernel=legacy`
                : originalParam;

            const url = new URL(c.req.url);
            if (runtime.config.privateMode || prefix === 'auto') {
                // Dispatch only the stored read-only conversion through the inner app.
                // Client credentials and query overrides never cross this boundary.
                const headers = new Headers();
                if (clientUa) {
                    headers.set('User-Agent', clientUa);
                }
                return app.fetch(new Request(`${url.origin}/${resolvedPrefix}${effectiveQuery}`, { headers }), c.env);
            }
            return c.redirect(`${url.origin}/${resolvedPrefix}${effectiveQuery}`);
        } catch (error) {
            return handleError(c, error, runtime.logger);
        }
    };

    app.get('/a/:code', redirectHandler('auto'));
    app.get('/s/:code', redirectHandler('surge'));
    app.get('/b/:code', redirectHandler('singbox'));
    app.get('/c/:code', redirectHandler('clash'));
    app.get('/k/:code', redirectHandler('clash-legacy'));
    app.get('/x/:code', redirectHandler('xray'));
    app.get('/l/:code', redirectHandler('loon'));
    app.get('/q/:code', redirectHandler('quanx'));
    app.get('/f/:code', redirectHandler('surfboard'));

    app.post('/config', async (c) => {
        try {
            const { type, content } = await c.req.json();
            const storage = requireConfigStorage(services.configStorage);
            const configId = await storage.saveConfig(type, content);
            return c.text(configId);
        } catch (error) {
            if (error instanceof SyntaxError) {
                return c.text(`Invalid format: ${error.message}`, 400);
            }
            return handleError(c, error, runtime.logger);
        }
    });

    app.get('/resolve', async (c) => {
        try {
            const shortUrl = c.req.query('url');
            const t = c.get('t');
            if (!shortUrl) return c.text(t('missingUrl'), 400);

            let urlObj;
            try {
                urlObj = new URL(shortUrl);
            } catch {
                return c.text(t('invalidShortUrl'), 400);
            }
            const pathParts = urlObj.pathname.split('/');
            if (pathParts.length < 3) return c.text(t('invalidShortUrl'), 400);

            const prefix = pathParts[1];
            const shortCode = pathParts[2];
            const mapping = {
                a: 'auto',
                b: 'singbox',
                c: 'clash',
                k: 'clash',
                x: 'xray',
                s: 'surge',
                l: 'loon',
                q: 'quanx',
                f: 'surfboard'
            };
            if (!mapping[prefix]) return c.text(t('invalidShortUrl'), 400);

            const shortLinks = requireShortLinkService(services.shortLinks);
            const originalParam = await shortLinks.resolveShortCode(shortCode);
            if (!originalParam) return c.text(t('shortUrlNotFound'), 404);

            const effectiveQuery = prefix === 'k'
                ? `${originalParam}${originalParam.includes('?') ? '&' : '?'}clash_kernel=legacy`
                : originalParam;
            const originalUrl = `${urlObj.origin}/${mapping[prefix]}${effectiveQuery}`;
            return c.json({ originalUrl });
        } catch (error) {
            return handleError(c, error, runtime.logger);
        }
    });

    const serveStaticJsBundle = (rawEtag, jsSource) => (c) => {
        const etag = `"${rawEtag}"`;
        const ifNoneMatch = getRequestHeader(c.req, 'If-None-Match');
        if (ifNoneMatch && (ifNoneMatch === etag || ifNoneMatch === rawEtag)) {
            return c.body(null, 304, {
                ETag: etag,
                'Cache-Control': 'public, max-age=31536000, immutable'
            });
        }
        const versionParam = c.req.query('v');
        const cacheControl = versionParam === rawEtag
            ? 'public, max-age=31536000, immutable'
            : 'public, max-age=3600';
        return c.text(jsSource, 200, {
            'Content-Type': 'application/javascript; charset=utf-8',
            ETag: etag,
            'Cache-Control': cacheControl
        });
    };

    app.get('/assets/subsinker-editor.js', serveStaticJsBundle(CODEMIRROR_BUNDLE_ETAG, CODEMIRROR_BUNDLE_JS));
    app.get('/assets/subsinker-converter.js', serveStaticJsBundle(CONVERTER_BUNDLE_ETAG, CONVERTER_BUNDLE_JS));

    app.get('/favicon.ico', async (c) => {
        if (!runtime.assetFetcher) {
            return c.notFound();
        }
        try {
            return await runtime.assetFetcher(c.req.raw);
        } catch (error) {
            runtime.logger.warn('Asset fetch failed', error);
            return c.notFound();
        }
    });
}
