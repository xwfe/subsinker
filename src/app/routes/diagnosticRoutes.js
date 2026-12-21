import { buildClashProfile } from '../../profiles/inlineClash.js';
import { buildNodePreview, resolveNodeSourceDetail } from '../../services/nodePreviewService.js';
import { probeTargetIpQuality, resolveNodeHostFromConfig } from '../../services/ipProbeService.js';
import { resolveExplicitUpstreamUa, handleError } from './queryHelpers.js';

export function registerDiagnosticRoutes(app, { runtime, services }) {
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
}
