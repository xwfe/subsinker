import { Hono } from 'hono';
import { basicAuth } from 'hono/basic-auth';
import { HTTPException } from 'hono/http-exception';

export function withPrivateAccess(app, config) {
    if (!config.privateMode) return app;

    const secured = new Hono();
    const authenticate = config.adminPassword
        ? basicAuth({
            username: config.adminUsername,
            password: config.adminPassword,
            realm: 'Sublink Admin',
            invalidUserMessage: '请输入管理员账号和密码。'
        })
        : null;

    secured.use('*', async (c, next) => {
        await next();
        // Apply after dispatch so generated responses retain these headers too.
        c.header('Cache-Control', 'no-store');
        c.header('Referrer-Policy', 'no-referrer');
        c.header('X-Content-Type-Options', 'nosniff');
        c.header('X-Frame-Options', 'DENY');
        c.header('X-Robots-Tag', 'noindex, nofollow');
    });

    secured.use('*', async (c, next) => {
        // Fail closed during first deployment or after a secret is removed.
        if (!authenticate) return c.text('管理员密码尚未配置。', 503);

        const readOnly = ['GET', 'HEAD'].includes(c.req.method);
        const subscription = /^\/[bcxs]\/[A-Za-z0-9_-]{24,128}$/.test(c.req.path);
        if (readOnly && (subscription || c.req.path === '/favicon.ico')) return next();

        if (!readOnly) {
            const origin = c.req.header('Origin');
            if ((origin && origin !== new URL(c.req.url).origin)
                || c.req.header('Sec-Fetch-Site') === 'cross-site') {
                return c.text('拒绝跨站写入。', 403);
            }
            const contentType = c.req.header('Content-Type')?.split(';')[0].trim().toLowerCase();
            if (contentType !== 'application/json') return c.text('请使用 JSON 请求。', 415);
        }
        try {
            return await authenticate(c, next);
        } catch (error) {
            if (error instanceof HTTPException && error.status === 401) return error.getResponse();
            throw error;
        }
    });

    secured.route('/', app);
    return secured;
}
