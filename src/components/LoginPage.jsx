/** @jsxRuntime automatic */
/** @jsxImportSource hono/jsx */
import { raw } from 'hono/html';
import { Layout } from './Layout.jsx';
import { APP_NAME } from '../constants.js';
import { getLoginCopy } from './login/loginCopy.js';
import { buildLoginInlineScript } from './login/loginClientScript.js';

export const LoginPage = ({
    lang = 'zh-CN',
    defaultUsername = 'admin',
    turnstileSiteKey = '',
    turnstileStrict = false,
    passkeySupported = false,
    initialChallenge = null
}) => {
    const isEn = lang === 'en-US';
    const nextLang = isEn ? 'zh-CN' : 'en-US';
    const nextLangLabel = isEn ? '中文' : 'EN';
    const useTurnstilePrimary = Boolean(turnstileSiteKey);
    const ssrSvg = initialChallenge && typeof initialChallenge.svg === 'string' ? initialChallenge.svg : '';
    const ssrToken = initialChallenge && typeof initialChallenge.challengeToken === 'string' ? initialChallenge.challengeToken : '';
    const ssrDiff = initialChallenge && Number.isInteger(initialChallenge.powDifficulty) ? initialChallenge.powDifficulty : 12;
    const ssrHasPasskeys = Boolean(initialChallenge && initialChallenge.hasPasskeys);

    const copy = getLoginCopy(isEn);
    const turnstileScriptUrl = ['https:', '', 'challenges.cloudflare.com', 'turnstile', 'v0', 'api.js'].join('/');

    const inlineScript = buildLoginInlineScript({
        copy,
        useTurnstilePrimary,
        turnstileStrict,
        ssrToken,
        ssrDiff
    });
    return (
        <Layout lang={lang} title={copy.pageTitle} description={copy.subtitle} minimalShell={true}>
            <div class="ss-shell">
                <header class="ss-hdr">
                    <div class="ss-hdr-in">
                        <a href="/" class="ss-brand">
                            <span class="ss-brand-box">
                                <img src="/favicon.ico" alt={`${APP_NAME} logo`} width="16" height="16" />
                            </span>
                            <span>{APP_NAME}</span>
                        </a>
                        <div class="ss-top-actions">
                            <a href={`/?lang=${nextLang}`} class="ss-top-btn">
                                {nextLangLabel}
                            </a>
                            <button
                                id="subsinker-theme-toggle"
                                type="button"
                                class="ss-top-btn"
                                aria-label={copy.toggleTheme}
                                title={copy.toggleTheme}
                            >
                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                                    <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />
                                </svg>
                            </button>
                        </div>
                    </div>
                </header>

                <main class="ss-main">
                    <div class="ss-card">
                        <div>
                            <div class="ss-badge">
                                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                                    <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                                </svg>
                                <span>{copy.badge}</span>
                            </div>
                            <h1 class="ss-h1">{copy.heading}</h1>
                            <p class="ss-sub">{copy.subtitle}</p>
                        </div>

                        {passkeySupported ? (
                            <div id="subsinker-passkey-box" class={`ss-pk-box${ssrHasPasskeys ? '' : ' hidden'}`}>
                                <button
                                    id="subsinker-passkey-login-btn"
                                    type="button"
                                    class="ss-pk-btn"
                                >
                                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                                        <path d="M12 10a2 2 0 0 0-2 2c0 1.02-.1 2.51-.26 4" />
                                        <path d="M14 13.12c0 2.38 0 6.38-1 8.88" />
                                        <path d="M17.29 21.02c.12-.6.43-2.3.5-3.02" />
                                        <path d="M2 12a10 10 0 0 1 18-6" />
                                        <path d="M2 16h.01" />
                                        <path d="M21.8 16c.2-2 .131-5.354 0-6" />
                                        <path d="M5 19.5C5.5 18 6 15 6 12a6 6 0 0 1 .34-2" />
                                        <path d="M8.65 22c.21-.66.45-1.32.57-2" />
                                        <path d="M9 6.8a6 6 0 0 1 9 5.2v2" />
                                    </svg>
                                    <span id="subsinker-passkey-login-label">{copy.passkeyBtn}</span>
                                    <span id="subsinker-passkey-ready-badge" class={`ss-pk-tag${ssrHasPasskeys ? '' : ' hidden'}`}>{copy.passkeyReadyBadge}</span>
                                </button>
                                <div class="ss-divider">
                                    <span>{copy.passkeyDivider}</span>
                                </div>
                            </div>
                        ) : null}

                        <form id="subsinker-login-form" method="post" action="/auth/login" class="ss-form" novalidate>
                            <div class="hidden" aria-hidden="true">
                                <input id="subsinker-website-hp" name="website" type="text" tabindex="-1" autocomplete="off" />
                            </div>

                            <div>
                                <label for="subsinker-username" class="ss-lbl">{copy.usernameLabel}</label>
                                <div class="ss-field">
                                    <span class="ss-icon-left">
                                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                                            <path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" />
                                            <circle cx="12" cy="7" r="4" />
                                        </svg>
                                    </span>
                                    <input
                                        id="subsinker-username"
                                        name="username"
                                        type="text"
                                        value={defaultUsername}
                                        autocomplete="username"
                                        class="ss-input ss-input-pl"
                                    />
                                </div>
                            </div>

                            <div>
                                <label for="subsinker-password" class="ss-lbl">{copy.passwordLabel}</label>
                                <div class="ss-field">
                                    <span class="ss-icon-left">
                                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                                            <rect width="18" height="11" x="3" y="11" rx="2" ry="2" />
                                            <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                                        </svg>
                                    </span>
                                    <input
                                        id="subsinker-password"
                                        name="password"
                                        type="password"
                                        placeholder={copy.passwordPlaceholder}
                                        autocomplete="current-password"
                                        required
                                        class="ss-input ss-input-pw"
                                    />
                                    <button
                                        id="subsinker-toggle-pw"
                                        type="button"
                                        aria-label={copy.showPassword}
                                        class="ss-pw-toggle"
                                    >
                                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                                            <path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z" />
                                            <circle cx="12" cy="12" r="3" />
                                        </svg>
                                    </button>
                                </div>
                            </div>

                            {useTurnstilePrimary ? (
                                <div id="subsinker-turnstile-wrap">
                                    <span class="ss-lbl">{copy.cfLabel}</span>
                                    <div class="ss-cf-box">
                                        <div class="cf-turnstile" data-sitekey={turnstileSiteKey} data-theme="auto"></div>
                                        {!turnstileStrict ? (
                                            <button id="subsinker-cf-fallback-btn" type="button" class="ss-link-btn">
                                                {copy.cfFallbackBtn}
                                            </button>
                                        ) : null}
                                    </div>
                                </div>
                            ) : null}

                            <div id="subsinker-local-captcha-wrap" class={useTurnstilePrimary ? 'hidden' : ''}>
                                <div class="ss-lbl-row">
                                    <label for="subsinker-captcha-answer" class="ss-lbl">{copy.captchaLabel}</label>
                                    <span id="subsinker-pow-status" class="ss-pow">
                                        {ssrToken ? copy.powComputing : copy.captchaLoading}
                                    </span>
                                </div>
                                <div class="ss-cap-row">
                                    <input
                                        id="subsinker-captcha-answer"
                                        name="captchaAnswer"
                                        type="text"
                                        inputmode="numeric"
                                        autocomplete="off"
                                        placeholder={copy.captchaPlaceholder}
                                        class="ss-input ss-input-mono"
                                    />
                                    <button
                                        id="subsinker-captcha-svg"
                                        type="button"
                                        title={copy.captchaRefreshTitle}
                                        class="ss-cap-btn"
                                    >
                                        {ssrSvg ? raw(ssrSvg) : copy.captchaLoading}
                                    </button>
                                </div>
                                {useTurnstilePrimary ? (
                                    <div style="margin-top:0.45rem;text-align:right;">
                                        <button id="subsinker-cf-back-btn" type="button" class="ss-link-btn">
                                            {copy.cfBackBtn}
                                        </button>
                                    </div>
                                ) : null}
                            </div>

                            <div>
                                <label class="ss-rem">
                                    <input id="subsinker-remember" name="remember" type="checkbox" checked />
                                    <span>
                                        <span class="ss-rem-title">{copy.rememberLabel}</span>
                                        <span class="ss-rem-hint">{copy.rememberHint}</span>
                                    </span>
                                </label>
                            </div>

                            <div id="subsinker-login-error" role="alert" class="ss-err hidden">
                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="flex-shrink:0;" aria-hidden="true">
                                    <circle cx="12" cy="12" r="10" />
                                    <line x1="12" x2="12" y1="8" y2="12" />
                                    <line x1="12" x2="12.01" y1="16" y2="16" />
                                </svg>
                                <span id="subsinker-login-error-text"></span>
                            </div>

                            <button id="subsinker-login-submit" type="submit" class="ss-submit">
                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                                    <path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4" />
                                    <polyline points="10 17 15 12 10 7" />
                                    <line x1="15" x2="3" y1="12" y2="12" />
                                </svg>
                                <span id="subsinker-login-submit-label">{copy.submitBtn}</span>
                            </button>
                        </form>

                        <details class="ss-details">
                            <summary>
                                <span>{copy.forgotSummary}</span>
                                <span>▾</span>
                            </summary>
                            <div style="margin-top:0.65rem;line-height:1.5;">
                                <div>{copy.forgotLocal}</div>
                                <code class="ss-code">cat .dev.vars</code>
                                <div>{copy.forgotReset}</div>
                                <code class="ss-code">npm run set-password</code>
                            </div>
                        </details>
                    </div>
                </main>
            </div>
            {useTurnstilePrimary ? raw(`<script src="${turnstileScriptUrl}" async defer></script>`) : null}
            {raw(`<script>${inlineScript}</script>`)}
        </Layout>
    );
};
