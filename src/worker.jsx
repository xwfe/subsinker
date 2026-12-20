import { createApp } from './app/createApp.jsx';
import { createCloudflareRuntime } from './runtime/cloudflare.js';

let honoApp;
let cachedEnvSignature = '';

function getApp(env) {
    const hasKv = Boolean(env?.SUBSINKER_KV || env?.XUKER_KV || env?.SUBLINK_KV);
    const hasApiToken = Boolean(env?.API_TOKEN || env?.SUBSINKER_API_TOKEN || env?.XUKER_API_TOKEN);
    const turnstileSig = `${env?.TURNSTILE_SITE_KEY ?? ''}|${Boolean(env?.TURNSTILE_SECRET_KEY)}|${env?.TURNSTILE_STRICT ?? ''}`;
    const sig = `${env?.PRIVATE_MODE ?? ''}|${Boolean(env?.ADMIN_PASSWORD)}|${env?.ADMIN_USERNAME ?? ''}|${hasApiToken}|${turnstileSig}|${hasKv}`;
    if (!honoApp || cachedEnvSignature !== sig) {
        const runtime = createCloudflareRuntime(env);
        honoApp = createApp(runtime);
        cachedEnvSignature = sig;
    }
    return honoApp;
}

export default {
    fetch(request, env, ctx) {
        const app = getApp(env);
        return app.fetch(request, env, ctx);
    }
};
