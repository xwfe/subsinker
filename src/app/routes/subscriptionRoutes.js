import { SingboxConfigBuilder } from '../../builders/SingboxConfigBuilder.js';
import { ClashConfigBuilder } from '../../builders/ClashConfigBuilder.js';
import { SurgeConfigBuilder } from '../../builders/SurgeConfigBuilder.js';
import { LoonConfigBuilder } from '../../builders/LoonConfigBuilder.js';
import { QuantumultXConfigBuilder } from '../../builders/QuantumultXConfigBuilder.js';
import { SurfboardConfigBuilder } from '../../builders/SurfboardConfigBuilder.js';
import { encodeBase64 } from '../../utils.js';
import { buildMergedUriList } from '../../services/nodePreviewService.js';
import { buildClashProfile } from '../../profiles/inlineClash.js';
import { PREDEFINED_RULE_SETS, generateSubconverterConfig } from '../../config/index.js';
import { detectClientTargetFromUserAgent, isRecognizedProxyClientUa } from '../../utils/clientDetector.js';
import {
    SING_BOX_CONFIG,
    SING_BOX_CONFIG_V1_11,
    resolveExplicitUpstreamUa,
    shouldBlockNonClientRequest,
    extractQueryFilterOptions,
    parseUpdateIntervalHours,
    parseSelectedRules,
    parseJsonArray,
    parseBooleanFlag,
    resolveSingboxConfigTier,
    resolveSingboxConfigVersion,
    getRequestHeader,
    requireConfigStorage,
    handleError
} from './queryHelpers.js';

export function registerSubscriptionRoutes(app, { runtime, services }) {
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
}
