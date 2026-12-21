/** @jsxRuntime automatic */
/** @jsxImportSource hono/jsx */
import { Hono } from 'hono';
import { Layout } from '../components/Layout.jsx';
import { Navbar } from '../components/Navbar.jsx';
import { Form } from '../components/Form.jsx';
import { Footer } from '../components/Footer.jsx';
import { UpdateChecker } from '../components/UpdateChecker.jsx';
import { SingboxConfigBuilder } from '../builders/SingboxConfigBuilder.js';
import { ClashConfigBuilder } from '../builders/ClashConfigBuilder.js';
import { SurgeConfigBuilder } from '../builders/SurgeConfigBuilder.js';
import { LoonConfigBuilder } from '../builders/LoonConfigBuilder.js';
import { QuantumultXConfigBuilder } from '../builders/QuantumultXConfigBuilder.js';
import { SurfboardConfigBuilder } from '../builders/SurfboardConfigBuilder.js';
import { createTranslator, resolveLanguage } from '../i18n/index.js';
import { encodeBase64 } from '../utils.js';
import { APP_NAME, APP_SUBTITLE } from '../constants.js';
import { ShortLinkService } from '../services/shortLinkService.js';
import { ConfigStorageService } from '../services/configStorageService.js';
import { SnapshotHistoryService } from '../services/snapshotHistoryService.js';
import { ServiceError, MissingDependencyError } from '../services/errors.js';
import { buildMergedUriList, buildNodePreview, resolveNodeSourceDetail } from '../services/nodePreviewService.js';
import { probeTargetIpQuality, resolveNodeHostFromConfig } from '../services/ipProbeService.js';
import { normalizeRuntime } from '../runtime/runtimeConfig.js';
import { withPrivateAccess } from './privateAccess.js';
import { buildClashProfile } from '../profiles/inlineClash.js';
import { PREDEFINED_RULE_SETS, SING_BOX_CONFIG, SING_BOX_CONFIG_V1_11, generateSubconverterConfig } from '../config/index.js';
import { CODEMIRROR_BUNDLE_ETAG, CODEMIRROR_BUNDLE_JS } from '../generated/codemirrorBundle.js';
import { CONVERTER_BUNDLE_ETAG, CONVERTER_BUNDLE_JS } from '../generated/converterBundle.js';
import { DEFAULT_UPSTREAM_USER_AGENT } from '../parsers/sourceDirectives.js';
import { detectClientTargetFromUserAgent, isRecognizedProxyClientUa } from '../utils/clientDetector.js';

function resolveExplicitUpstreamUa(rawUa) {
    return typeof rawUa === 'string' && rawUa.trim() ? rawUa.trim() : DEFAULT_UPSTREAM_USER_AGENT;
}

export function createApp(bindings = {}) {
    const runtime = normalizeRuntime(bindings);
    const services = {
        shortLinks: runtime.kv ? new ShortLinkService(runtime.kv, { shortLinkTtlSeconds: runtime.config.shortLinkTtlSeconds }) : null,
        configStorage: runtime.kv ? new ConfigStorageService(runtime.kv, { configTtlSeconds: runtime.config.configTtlSeconds }) : null,
        snapshotHistory: runtime.kv ? new SnapshotHistoryService(runtime.kv) : null
    };

    const app = new Hono();

    app.use('*', async (c, next) => {
        // Keep the UI and generated group names stable across devices.
        const lang = resolveLanguage(c.req.query('lang') || 'zh-CN');
        c.set('lang', lang);
        c.set('t', createTranslator(lang));
        await next();
    });

    const renderWorkspaceShell = (initialWorkspace) => (c) => {
        const t = c.get('t');
        const lang = resolveLanguage(c.get('lang'));
        const subtitle = APP_SUBTITLE[lang] || APP_SUBTITLE['zh-CN'];
        const initialMaxWidth = initialWorkspace === 'converter' ? 'max-w-7xl' : 'max-w-5xl';

        return c.html(
            <Layout
                lang={lang}
                title={t('pageTitle')}
                description={t('pageDescription')}
                keywords={t('pageKeywords')}
                initialWorkspace={initialWorkspace}
            >
                <div class="flex flex-col min-h-screen">
                    <Navbar t={t} lang={lang} privateMode={runtime.config.privateMode} initialWorkspace={initialWorkspace} />
                    <main class="flex-1">
                        <div
                            class={`${initialMaxWidth} mx-auto px-4 sm:px-6 pt-20 pb-12 transition-[max-width] duration-200`}
                            x-bind:class="activeWorkspace === 'converter' ? 'max-w-7xl' : 'max-w-5xl'"
                        >
                            <Form t={t} lang={lang} appName={APP_NAME} subtitle={subtitle} initialWorkspace={initialWorkspace} />
                        </div>
                    </main>
                    <Footer t={t} lang={lang} />
                    {!runtime.config.privateMode ? <UpdateChecker t={t} /> : null}
                </div>
            </Layout>
        );
    };

    app.get('/', renderWorkspaceShell('hub'));
    app.get('/converter', renderWorkspaceShell('converter'));
    app.get('/rules', renderWorkspaceShell('rules'));

    const shouldBlockNonClientRequest = (c) => {
        if (!parseBooleanFlag(c.req.query('client_only'))) return false;
        const ua = getRequestHeader(c.req, 'User-Agent') || '';
        return !isRecognizedProxyClientUa(ua);
    };

    app.get('/singbox', async (c) => {
        try {
            if (shouldBlockNonClientRequest(c)) {
                return c.text('Not Found', 404, { 'Cache-Control': 'no-store' });
            }
            const config = c.req.query('config');
            if (!config) {
                return c.text('Missing config parameter', 400);
            }

            const selectedRules = parseSelectedRules(c.req.query('selectedRules'));
            const customRules = parseJsonArray(c.req.query('customRules'));
            const requestUserAgent = getRequestHeader(c.req, 'User-Agent') || '';
            const upstreamUa = resolveExplicitUpstreamUa(c.req.query('ua'));
            const groupByCountry = parseBooleanFlag(c.req.query('group_by_country'));
            const includeAutoSelect = c.req.query('include_auto_select') !== 'false';
            const enableClashUI = parseBooleanFlag(c.req.query('enable_clash_ui'));
            const externalController = c.req.query('external_controller');
            const externalUiDownloadUrl = c.req.query('external_ui_download_url');
            const configId = c.req.query('configId');
            const lang = c.get('lang');

            const requestedSingboxVersion = c.req.query('singbox_version') || c.req.query('sb_version') || c.req.query('sb_ver');
            const singboxConfigVersion = resolveSingboxConfigVersion(requestedSingboxVersion, requestUserAgent);

            let baseConfig = singboxConfigVersion === '1.11' ? SING_BOX_CONFIG_V1_11 : SING_BOX_CONFIG;
            if (configId?.startsWith('singbox_')) {
                const storage = requireConfigStorage(services.configStorage);
                const storedConfig = await storage.getConfigById(configId);
                if (storedConfig) {
                    baseConfig = storedConfig;
                }
            }

            const builder = new SingboxConfigBuilder(
                config,
                selectedRules,
                customRules,
                baseConfig,
                lang,
                requestUserAgent || upstreamUa,
                groupByCountry,
                enableClashUI,
                externalController,
                externalUiDownloadUrl,
                singboxConfigVersion,
                includeAutoSelect
            );
            builder.setUpstreamUserAgent(upstreamUa);
            builder.setFilterOptions(extractQueryFilterOptions(c.req));
            builder.setRulesetMirror(c.req.query('ruleset_mirror'));
            await builder.build();
            const userinfo = builder.getSubscriptionUserinfo();
            if (userinfo) {
                c.header('subscription-userinfo', userinfo);
            }
            return c.json(builder.config);
        } catch (error) {
            return handleError(c, error, runtime.logger);
        }
    });

    app.post('/clash/validate', async (c) => {
        try {
            const { config, mode, ua, dedupe = true, filterInfoNodes = false, exclude = '', replace = '', rename = '' } = await c.req.json();
            const result = await buildClashProfile(config, mode, {
                userAgent: resolveExplicitUpstreamUa(ua),
                dedupe: dedupe !== false,
                filterInfoNodes: Boolean(filterInfoNodes),
                exclude: typeof exclude === 'string' ? exclude.trim() : '',
                replace: typeof replace === 'string' ? replace : '',
                rename: typeof rename === 'string' ? rename.trim() : ''
            });
            return c.json({
                nodeCount: result.nodeCount,
                dedupedCount: result.dedupedCount || 0,
                filteredInfoCount: result.filteredInfoCount || 0,
                excludedCount: result.excludedCount || 0,
                warnings: result.warnings,
                mode: result.mode
            });
        } catch (error) {
            if (error instanceof SyntaxError) return c.text('Invalid JSON', 400);
            return handleError(c, error, runtime.logger);
        }
    });

    app.post('/api/preview', async (c) => {
        try {
            const {
                config,
                mode = 'custom',
                ua,
                dedupe = true,
                filterInfoNodes = false,
                exclude = '',
                replace = '',
                rename = '',
                includeNodePayloads = false
            } = await c.req.json();
            const resolvedUa = resolveExplicitUpstreamUa(ua);
            const preview = await buildNodePreview(config, {
                mode,
                userAgent: resolvedUa,
                dedupe: dedupe !== false,
                filterInfoNodes: Boolean(filterInfoNodes),
                exclude: typeof exclude === 'string' ? exclude.trim() : '',
                replace: typeof replace === 'string' ? replace : '',
                rename: typeof rename === 'string' ? rename.trim() : '',
                includeNodePayloads: Boolean(includeNodePayloads)
            });
            return c.json(preview);
        } catch (error) {
            if (error instanceof SyntaxError) return c.text('Invalid JSON', 400);
            return handleError(c, error, runtime.logger);
        }
    });

    app.post('/api/preview/node-source', async (c) => {
        try {
            const { config, mode = 'custom', ua, sourceIndex = 0, nodeName = '', nodeOrdinal = -1 } = await c.req.json();
            const resolvedUa = resolveExplicitUpstreamUa(ua);
            const detail = await resolveNodeSourceDetail(config, {
                mode,
                userAgent: resolvedUa,
                sourceIndex,
                nodeName,
                nodeOrdinal
            });
            return c.json(detail);
        } catch (error) {
            if (error instanceof SyntaxError) return c.text('Invalid JSON', 400);
            return handleError(c, error, runtime.logger);
        }
    });

    app.post('/api/ip-probe', async (c) => {
        try {
            const {
                host = '',
                config = '',
                ua,
                sourceIndex = 0,
                nodeName = '',
                nodeOrdinal = -1,
                bypassCache = false
            } = await c.req.json();
            let targetHost = typeof host === 'string' ? host.trim() : '';
            if (!targetHost && config) {
                targetHost = await resolveNodeHostFromConfig(config, {
                    userAgent: resolveExplicitUpstreamUa(ua),
                    sourceIndex,
                    nodeName,
                    nodeOrdinal
                });
            }
            const report = await probeTargetIpQuality(targetHost, { bypassCache: Boolean(bypassCache) });
            return c.json(report);
        } catch (error) {
            if (error instanceof SyntaxError) return c.text('Invalid JSON', 400);
            return handleError(c, error, runtime.logger);
        }
    });

    app.get('/api/snapshots', async (c) => {
        try {
            if (!services.snapshotHistory) {
                return c.json({ synced: false, items: [] });
            }
            const items = await services.snapshotHistory.listSnapshots();
            return c.json({ synced: true, items });
        } catch (error) {
            return handleError(c, error, runtime.logger);
        }
    });

    app.post('/api/snapshots', async (c) => {
        try {
            if (!services.snapshotHistory) {
                return c.json({ ok: false, synced: false, message: 'Snapshot storage is unavailable' }, 503);
            }
            const body = await c.req.json();
            const item = await services.snapshotHistory.saveConversionSnapshot(body);
            return c.json({ ok: true, synced: true, deduped: Boolean(item.deduped), item }, item.deduped ? 200 : 201);
        } catch (error) {
            if (error instanceof SyntaxError) return c.text('Invalid JSON', 400);
            return handleError(c, error, runtime.logger);
        }
    });

    app.get('/api/snapshots/:id', async (c) => {
        try {
            if (!services.snapshotHistory) {
                return c.text('Snapshot storage is unavailable', 503);
            }
            const id = c.req.param('id');
            const record = await services.snapshotHistory.getSnapshot(id);
            if (!record) return c.text('Snapshot not found', 404);
            return c.json(record);
        } catch (error) {
            return handleError(c, error, runtime.logger);
        }
    });

    app.delete('/api/snapshots/:id', async (c) => {
        try {
            if (!services.snapshotHistory) {
                return c.text('Snapshot storage is unavailable', 503);
            }
            const id = c.req.param('id');
            const deleted = await services.snapshotHistory.deleteSnapshot(id);
            return c.json({ ok: true, deleted, id });
        } catch (error) {
            return handleError(c, error, runtime.logger);
        }
    });

    app.get('/clash', async (c) => {
        try {
            if (shouldBlockNonClientRequest(c)) {
                return c.text('Not Found', 404, { 'Cache-Control': 'no-store' });
            }
            const config = c.req.query('config');
            if (!config) {
                return c.text('Missing config parameter', 400);
            }
            const filterOptions = extractQueryFilterOptions(c.req);
            const upstreamUa = resolveExplicitUpstreamUa(c.req.query('ua'));
            const updateIntervalHours = parseUpdateIntervalHours(c.req.query('update_interval'));
            const clashMode = c.req.query('clash_mode') || 'custom';
            if (clashMode !== 'custom' && clashMode !== 'standard') {
                const result = await buildClashProfile(config, clashMode, {
                    ...filterOptions,
                    userAgent: upstreamUa
                });
                const inlineHeaders = {
                    'Content-Type': 'text/yaml; charset=utf-8',
                    'X-SubSinker-Mode': result.mode,
                    'X-SubSinker-Node-Count': String(result.nodeCount),
                    'X-SubSinker-Warning-Count': String(result.warnings.length)
                };
                if (result.subscriptionUserinfo) {
                    inlineHeaders['subscription-userinfo'] = result.subscriptionUserinfo;
                }
                if (updateIntervalHours !== null) {
                    inlineHeaders['profile-update-interval'] = String(updateIntervalHours);
                }
                return c.text(result.yaml, 200, inlineHeaders);
            }

            const selectedRules = parseSelectedRules(c.req.query('selectedRules'));
            const customRules = parseJsonArray(c.req.query('customRules'));
            const clientUa = getRequestHeader(c.req, 'User-Agent') || '';
            const groupByCountry = parseBooleanFlag(c.req.query('group_by_country'));
            const includeAutoSelect = c.req.query('include_auto_select') !== 'false';
            const expandProviders = parseBooleanFlag(c.req.query('expand_providers'));
            const enableClashUI = parseBooleanFlag(c.req.query('enable_clash_ui'));
            const externalController = c.req.query('external_controller');
            const externalUiDownloadUrl = c.req.query('external_ui_download_url');
            const configId = c.req.query('configId');
            const lang = c.get('lang');

            let baseConfig;
            if (configId?.startsWith('clash_')) {
                const storage = requireConfigStorage(services.configStorage);
                baseConfig = await storage.getConfigById(configId);
            }

            const builder = new ClashConfigBuilder(
                config,
                selectedRules,
                customRules,
                baseConfig,
                lang,
                clientUa,
                groupByCountry,
                enableClashUI,
                externalController,
                externalUiDownloadUrl,
                includeAutoSelect,
                expandProviders
            );
            builder.setUpstreamUserAgent(upstreamUa);
            builder.setFilterOptions(filterOptions);
            builder.setRulesetMirror(c.req.query('ruleset_mirror'));
            if (c.req.query('clash_kernel')) {
                builder.setClashKernel(c.req.query('clash_kernel'));
            }
            await builder.build();
            const userinfo = builder.getSubscriptionUserinfo();
            const headers = { 'Content-Type': 'text/yaml; charset=utf-8' };
            if (userinfo) {
                headers['subscription-userinfo'] = userinfo;
            }
            if (updateIntervalHours !== null) {
                headers['profile-update-interval'] = String(updateIntervalHours);
            }
            return c.text(builder.formatConfig(), 200, headers);
        } catch (error) {
            return handleError(c, error, runtime.logger);
        }
    });

    app.get('/surge', async (c) => {
        try {
            if (shouldBlockNonClientRequest(c)) {
                return c.text('Not Found', 404, { 'Cache-Control': 'no-store' });
            }
            const config = c.req.query('config');
            if (!config) {
                return c.text('Missing config parameter', 400);
            }

            const selectedRules = parseSelectedRules(c.req.query('selectedRules'));
            const customRules = parseJsonArray(c.req.query('customRules'));
            const clientUa = getRequestHeader(c.req, 'User-Agent') || '';
            const upstreamUa = resolveExplicitUpstreamUa(c.req.query('ua'));
            const groupByCountry = parseBooleanFlag(c.req.query('group_by_country'));
            const includeAutoSelect = c.req.query('include_auto_select') !== 'false';
            const configId = c.req.query('configId');
            const lang = c.get('lang');

            let baseConfig;
            if (configId?.startsWith('surge_')) {
                const storage = requireConfigStorage(services.configStorage);
                baseConfig = await storage.getConfigById(configId);
            }

            const builder = new SurgeConfigBuilder(
                config,
                selectedRules,
                customRules,
                baseConfig,
                lang,
                clientUa || upstreamUa,
                groupByCountry,
                includeAutoSelect
            );
            builder.setUpstreamUserAgent(upstreamUa);
            builder.setFilterOptions(extractQueryFilterOptions(c.req));
            builder.setRulesetMirror(c.req.query('ruleset_mirror'));
            builder.setSubscriptionUrl(c.req.url);
            const surgeIntervalHours = parseUpdateIntervalHours(c.req.query('update_interval'));
            if (surgeIntervalHours !== null) {
                builder.setUpdateIntervalHours(surgeIntervalHours);
            }
            await builder.build();

            const userinfo = builder.getSubscriptionUserinfo();
            if (userinfo) {
                c.header('subscription-userinfo', userinfo);
            }
            return c.text(builder.formatConfig());
        } catch (error) {
            return handleError(c, error, runtime.logger);
        }
    });

    app.get('/subconverter', (c) => {
        try {
            const rawSelectedRules = c.req.query('selectedRules');
            let selectedRules;

            if (!rawSelectedRules) {
                selectedRules = PREDEFINED_RULE_SETS.balanced;
            } else if (PREDEFINED_RULE_SETS[rawSelectedRules]) {
                selectedRules = PREDEFINED_RULE_SETS[rawSelectedRules];
            } else {
                try {
                    const parsed = JSON.parse(rawSelectedRules);
                    if (Array.isArray(parsed)) {
                        selectedRules = parsed;
                    } else {
                        return c.text('Invalid selectedRules: must be a preset name (minimal, balanced, comprehensive) or a JSON array', 400);
                    }
                } catch {
                    return c.text(`Invalid selectedRules: "${rawSelectedRules}" is not a valid preset name or JSON array. Valid presets: minimal, balanced, comprehensive`, 400);
                }
            }

            const includeAutoSelect = c.req.query('include_auto_select') !== 'false';
            const groupByCountry = parseBooleanFlag(c.req.query('group_by_country'));
            const customRules = parseJsonArray(c.req.query('customRules'));
            const lang = c.get('lang');

            const config = generateSubconverterConfig({
                selectedRules,
                customRules,
                lang,
                includeAutoSelect,
                groupByCountry
            });

            return c.text(config, 200, {
                'Content-Type': 'text/plain; charset=utf-8'
            });
        } catch (error) {
            return handleError(c, error, runtime.logger);
        }
    });

    app.get('/xray', async (c) => {
        if (shouldBlockNonClientRequest(c)) {
            return c.text('Not Found', 404, { 'Cache-Control': 'no-store' });
        }
        const inputString = c.req.query('config');
        if (!inputString) {
            return c.text('Missing config parameter', 400);
        }

        const upstreamUa = resolveExplicitUpstreamUa(c.req.query('ua'));
        const filterOptions = extractQueryFilterOptions(c.req);
        const { uris, subscriptionUserinfo } = await buildMergedUriList(inputString, upstreamUa, runtime.logger, filterOptions);

        const finalString = uris.join('\n');
        if (!finalString) {
            return c.text('Missing config parameter', 400);
        }

        const responseHeaders = {};
        if (subscriptionUserinfo) {
            responseHeaders['subscription-userinfo'] = subscriptionUserinfo;
        }

        return c.text(encodeBase64(finalString), 200, responseHeaders);
    });

    const buildIniPlatformHandler = (BuilderClass, { attachManagedUrl = false } = {}) => async (c) => {
        try {
            if (shouldBlockNonClientRequest(c)) {
                return c.text('Not Found', 404, { 'Cache-Control': 'no-store' });
            }
            const config = c.req.query('config');
            if (!config) {
                return c.text('Missing config parameter', 400);
            }
            const selectedRules = parseSelectedRules(c.req.query('selectedRules'));
            const customRules = parseJsonArray(c.req.query('customRules'));
            const clientUa = getRequestHeader(c.req, 'User-Agent') || '';
            const upstreamUa = resolveExplicitUpstreamUa(c.req.query('ua'));
            const groupByCountry = parseBooleanFlag(c.req.query('group_by_country'));
            const includeAutoSelect = c.req.query('include_auto_select') !== 'false';
            const lang = c.get('lang');

            const builder = new BuilderClass(
                config,
                selectedRules,
                customRules,
                undefined,
                lang,
                clientUa || upstreamUa,
                groupByCountry,
                includeAutoSelect
            );
            builder.setUpstreamUserAgent(upstreamUa);
            builder.setFilterOptions(extractQueryFilterOptions(c.req));
            builder.setRulesetMirror(c.req.query('ruleset_mirror'));
            if (attachManagedUrl && typeof builder.setSubscriptionUrl === 'function') {
                builder.setSubscriptionUrl(c.req.url);
                const iniIntervalHours = parseUpdateIntervalHours(c.req.query('update_interval'));
                if (iniIntervalHours !== null && typeof builder.setUpdateIntervalHours === 'function') {
                    builder.setUpdateIntervalHours(iniIntervalHours);
                }
            }
            await builder.build();
            const userinfo = builder.getSubscriptionUserinfo();
            if (userinfo) {
                c.header('subscription-userinfo', userinfo);
            }
            return c.text(builder.formatConfig(), 200, { 'Content-Type': 'text/plain; charset=utf-8' });
        } catch (error) {
            return handleError(c, error, runtime.logger);
        }
    };

    app.get('/loon', buildIniPlatformHandler(LoonConfigBuilder));
    app.get('/quanx', buildIniPlatformHandler(QuantumultXConfigBuilder));
    app.get('/surfboard', buildIniPlatformHandler(SurfboardConfigBuilder, { attachManagedUrl: true }));

    app.get('/auto', async (c) => {
        try {
            const clientUa = getRequestHeader(c.req, 'User-Agent') || '';
            if (parseBooleanFlag(c.req.query('client_only')) && !isRecognizedProxyClientUa(clientUa)) {
                return c.text('Not Found', 404, { 'Cache-Control': 'no-store' });
            }
            const target = detectClientTargetFromUserAgent(clientUa, 'clash');
            const url = new URL(c.req.url);
            const headers = new Headers();
            if (clientUa) headers.set('User-Agent', clientUa);
            return app.fetch(new Request(`${url.origin}/${target}${url.search}`, { headers }), c.env);
        } catch (error) {
            return handleError(c, error, runtime.logger);
        }
    });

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

    return withPrivateAccess(app, runtime.config, runtime.kv);
}

function extractQueryFilterOptions(req) {
    const dedupeRaw = req.query('dedupe');
    const dedupe = dedupeRaw === undefined ? true : !(dedupeRaw === 'false' || dedupeRaw === '0');
    const filterInfoNodes = parseBooleanFlag(req.query('filter_info_nodes'));
    const exclude = (req.query('exclude') || '').trim();
    const replace = req.query('replace') || '';
    const rename = (req.query('rename') || '').trim();
    return { dedupe, filterInfoNodes, exclude, replace, rename };
}

export function parseUpdateIntervalHours(raw) {
    if (raw === undefined || raw === null) return null;
    const trimmed = String(raw).trim();
    if (!trimmed || !/^\d+$/.test(trimmed)) return null;
    const hours = Number(trimmed);
    return (Number.isInteger(hours) && hours >= 1 && hours <= 8760) ? hours : null;
}

export function parseSelectedRules(raw) {
    if (!raw) return [];

    if (typeof raw === 'string' && PREDEFINED_RULE_SETS[raw]) {
        return PREDEFINED_RULE_SETS[raw];
    }

    try {
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? parsed : [];
    } catch {
        console.warn(`Failed to parse selectedRules: ${raw}, falling back to minimal`);
        return PREDEFINED_RULE_SETS.minimal;
    }
}

function parseJsonArray(raw) {
    if (!raw) return [];
    try {
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? parsed : [];
    } catch {
        return [];
    }
}

function parseBooleanFlag(value) {
    return value === 'true' || value === true;
}

function parseSemverLike(value) {
    if (typeof value !== 'string') {
        return null;
    }
    const trimmed = value.trim();
    if (!trimmed) {
        return null;
    }
    const match = trimmed.match(/(\d+)\.(\d+)(?:\.(\d+))?/);
    if (!match) {
        return null;
    }
    return {
        major: Number(match[1]),
        minor: Number(match[2]),
        patch: match[3] ? Number(match[3]) : 0
    };
}

function isSingboxLegacyConfig(version) {
    if (!version || Number.isNaN(version.major) || Number.isNaN(version.minor)) {
        return false;
    }
    if (version.major !== 1) {
        return version.major < 1;
    }
    return version.minor < 12;
}

// 1.14 swaps rule-set download_detour for http_client, which older clients
// reject as an unknown field, so it needs its own config tier.
function isSingboxModernConfig(version) {
    if (!version || Number.isNaN(version.major) || Number.isNaN(version.minor)) {
        return false;
    }
    if (version.major !== 1) {
        return version.major > 1;
    }
    return version.minor >= 14;
}

function resolveSingboxConfigTier(version) {
    if (isSingboxLegacyConfig(version)) return '1.11';
    return isSingboxModernConfig(version) ? '1.14' : '1.12';
}

function resolveSingboxConfigVersion(requestedVersion, userAgent) {
    const normalizedRequested = typeof requestedVersion === 'string' ? requestedVersion.trim().toLowerCase() : '';
    if (normalizedRequested && normalizedRequested !== 'auto') {
        if (normalizedRequested === 'legacy') return '1.11';
        if (normalizedRequested === 'latest') return '1.14';
        const parsed = parseSemverLike(normalizedRequested);
        if (parsed) {
            return resolveSingboxConfigTier(parsed);
        }
    }

    if (typeof userAgent === 'string' && userAgent) {
        const uaMatch = userAgent.match(/sing-box\/(\d+\.\d+(?:\.\d+)?)/i) || userAgent.match(/sing-box\s+(\d+\.\d+(?:\.\d+)?)/i);
        const versionString = uaMatch?.[1];
        const parsed = versionString ? parseSemverLike(versionString) : null;
        if (parsed) {
            return resolveSingboxConfigTier(parsed);
        }
    }

    return '1.12';
}

function getRequestHeader(request, name) {
    if (!request || !name) {
        return undefined;
    }

    try {
        const value = request.header(name);
        if (value !== undefined) {
            return value;
        }
    } catch {
        // Fallback if HonoRequest.header cannot read from the raw request.
    }

    const headers = request.raw?.headers;
    if (!headers) {
        return undefined;
    }

    if (typeof headers.get === 'function') {
        return headers.get(name) ?? headers.get(name.toLowerCase()) ?? undefined;
    }

    if (typeof headers === 'object') {
        const lowerName = name.toLowerCase();
        const headerValue = headers[lowerName] ?? headers[name];
        if (Array.isArray(headerValue)) {
            return headerValue[0];
        }
        return headerValue;
    }

    return undefined;
}

function requireShortLinkService(service) {
    if (!service) {
        throw new MissingDependencyError('Short link functionality is unavailable');
    }
    return service;
}

function requireConfigStorage(service) {
    if (!service) {
        throw new MissingDependencyError('Config storage functionality is unavailable');
    }
    return service;
}

function handleError(c, error, logger) {
    if (error instanceof ServiceError) {
        return c.text(error.message, error.status);
    }
    logger.error?.('Unhandled error', error);
    return c.text(`Error: ${error.message}`, 500);
}
