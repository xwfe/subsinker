import { CloudflareKVAdapter } from '../adapters/kv/cloudflareKv.js';

export function createCloudflareRuntime(env) {
    const kvNamespace = env?.XUKER_KV || env?.SUBLINK_KV;
    const hasAdminPassword = typeof env?.ADMIN_PASSWORD === 'string' && env.ADMIN_PASSWORD.trim().length > 0;
    const config = {
        privateMode: env?.PRIVATE_MODE === 'true' || (env?.PRIVATE_MODE !== 'false' && hasAdminPassword),
        adminUsername: env?.ADMIN_USERNAME,
        adminPassword: env?.ADMIN_PASSWORD
    };
    if (env?.TURNSTILE_SITE_KEY) config.turnstileSiteKey = env.TURNSTILE_SITE_KEY;
    if (env?.TURNSTILE_SECRET_KEY) config.turnstileSecretKey = env.TURNSTILE_SECRET_KEY;

    return {
        kv: kvNamespace ? new CloudflareKVAdapter(kvNamespace) : null,
        assetFetcher: env?.ASSETS ? (request) => env.ASSETS.fetch(request) : null,
        logger: console,
        config
    };
}
