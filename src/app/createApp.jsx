/** @jsxRuntime automatic */
/** @jsxImportSource hono/jsx */
import { Hono } from 'hono';
import { Layout } from '../components/Layout.jsx';
import { Navbar } from '../components/Navbar.jsx';
import { Form } from '../components/Form.jsx';
import { Footer } from '../components/Footer.jsx';
import { UpdateChecker } from '../components/UpdateChecker.jsx';
import { createTranslator, resolveLanguage } from '../i18n/index.js';
import { APP_NAME, APP_SUBTITLE } from '../constants.js';
import { ShortLinkService } from '../services/shortLinkService.js';
import { ConfigStorageService } from '../services/configStorageService.js';
import { SnapshotHistoryService } from '../services/snapshotHistoryService.js';
import { normalizeRuntime } from '../runtime/runtimeConfig.js';
import { withPrivateAccess } from './privateAccess.js';
import { registerDiagnosticRoutes } from './routes/diagnosticRoutes.js';
import { registerSubscriptionRoutes } from './routes/subscriptionRoutes.js';
import { registerShortlinkAndAssetRoutes } from './routes/shortlinkAndAssetRoutes.js';
import { getRequestHeader, parseUpdateIntervalHours, parseSelectedRules } from './routes/queryHelpers.js';

export { parseUpdateIntervalHours, parseSelectedRules };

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
                            class={`${initialMaxWidth} mx-auto px-3 sm:px-6 pt-16 sm:pt-20 pb-10 sm:pb-12 transition-[max-width] duration-200`}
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


    registerDiagnosticRoutes(app, { runtime, services });
    registerSubscriptionRoutes(app, { runtime, services });
    registerShortlinkAndAssetRoutes(app, { runtime, services });

    return withPrivateAccess(app, runtime.config, runtime.kv);
}
