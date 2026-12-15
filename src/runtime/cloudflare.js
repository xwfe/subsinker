import { CloudflareKVAdapter } from '../adapters/kv/cloudflareKv.js';

export function createCloudflareRuntime(env) {
    const kvNamespace = env?.XUKER_KV || env?.SUBLINK_KV;
    return {
        kv: kvNamespace ? new CloudflareKVAdapter(kvNamespace) : null,
        assetFetcher: env?.ASSETS ? (request) => env.ASSETS.fetch(request) : null,
        logger: console,
        config: {
            privateMode: env?.PRIVATE_MODE === 'true',
            adminUsername: env?.ADMIN_USERNAME,
            adminPassword: env?.ADMIN_PASSWORD
        }
    };
}
