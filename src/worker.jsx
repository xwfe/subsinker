import { createApp } from './app/createApp.jsx';
import { createCloudflareRuntime } from './runtime/cloudflare.js';

let honoApp;
let cachedEnvSignature = '';

function getApp(env) {
    const sig = `${env?.PRIVATE_MODE ?? ''}|${Boolean(env?.ADMIN_PASSWORD)}|${env?.ADMIN_USERNAME ?? ''}|${Boolean(env?.XUKER_KV || env?.SUBLINK_KV)}`;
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
