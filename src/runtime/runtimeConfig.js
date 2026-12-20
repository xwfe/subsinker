const DEFAULTS = {
    configTtlSeconds: 60 * 60 * 24 * 30
};

export function normalizeRuntime(runtime = {}) {
    return {
        kv: runtime.kv ?? null,
        assetFetcher: runtime.assetFetcher ?? null,
        logger: runtime.logger ?? console,
        config: {
            configTtlSeconds: runtime.config?.configTtlSeconds ?? DEFAULTS.configTtlSeconds,
            shortLinkTtlSeconds: runtime.config?.shortLinkTtlSeconds ?? null,
            privateMode: runtime.config?.privateMode === true,
            adminUsername: runtime.config?.adminUsername || 'admin',
            adminPassword: runtime.config?.adminPassword || '',
            apiToken: typeof runtime.config?.apiToken === 'string' ? runtime.config.apiToken.trim() : '',
            turnstileSiteKey: runtime.config?.turnstileSiteKey || '',
            turnstileSecretKey: runtime.config?.turnstileSecretKey || '',
            turnstileStrict: runtime.config?.turnstileStrict === true
        }
    };
}
