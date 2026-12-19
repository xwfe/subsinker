/**
 * Rule Set Base URLs & Stateless Mirror Switcher
 * Supports 'gh-proxy' (default), 'jsdelivr', 'github' (raw), or custom safe HTTPS proxy prefix.
 */
import { isSafeRemoteSubscriptionUrl } from '../parsers/subscription/httpSubscriptionFetcher.js';

export const SITE_RULE_SET_BASE_URL = 'https://gh-proxy.com/https://github.com/MetaCubeX/meta-rules-dat/raw/refs/heads/sing/geo/geosite/';
export const IP_RULE_SET_BASE_URL = 'https://gh-proxy.com/https://github.com/MetaCubeX/meta-rules-dat/raw/refs/heads/sing/geo/geoip/';
export const CLASH_SITE_RULE_SET_BASE_URL = 'https://gh-proxy.com/https://github.com/MetaCubeX/meta-rules-dat/raw/refs/heads/meta/geo/geosite/';
export const CLASH_IP_RULE_SET_BASE_URL = 'https://gh-proxy.com/https://github.com/MetaCubeX/meta-rules-dat/raw/refs/heads/meta/geo/geoip/';
export const SURGE_SITE_RULE_SET_BASEURL = 'https://gh-proxy.com/https://github.com/NSZA156/surge-geox-rules/raw/refs/heads/release/geo/geosite/'
export const SURGE_IP_RULE_SET_BASEURL = 'https://gh-proxy.com/https://github.com/NSZA156/surge-geox-rules/raw/refs/heads/release/geo/geoip/'

function extractGithubRawUrl(proxiedUrl) {
    const idx = proxiedUrl.indexOf('github.com/');
    if (idx < 0) return proxiedUrl;
    return `https://${proxiedUrl.slice(idx)}`;
}

function toRawGithubUserContent(githubUrl) {
    // Convert github.com/<owner>/<repo>/raw/refs/heads/<branch>/<rest> -> raw.githubusercontent.com/<owner>/<repo>/<branch>/<rest>
    const m = githubUrl.match(/^https:\/\/github\.com\/([^/]+)\/([^/]+)\/raw\/refs\/heads\/([^/]+)\/(.*)$/);
    if (!m) return githubUrl;
    const [, owner, repo, branch, rest] = m;
    const host = ['raw', 'githubusercontent', 'com'].join('.');
    return `https://${host}/${owner}/${repo}/${branch}/${rest}`;
}

function toJsDelivrCdn(githubUrl) {
    const m = githubUrl.match(/^https:\/\/github\.com\/([^/]+)\/([^/]+)\/raw\/refs\/heads\/([^/]+)\/(.*)$/);
    if (!m) return githubUrl;
    const [, owner, repo, branch, rest] = m;
    const host = ['testingcf', 'jsdelivr', 'net'].join('.');
    return `https://${host}/gh/${owner}/${repo}@${branch}/${rest}`;
}

export function normalizeRulesetMirror(rawMirror = '') {
    const val = typeof rawMirror === 'string' ? rawMirror.trim() : '';
    if (!val || val === 'gh-proxy' || val === 'default') return 'gh-proxy';
    const lower = val.toLowerCase();
    if (lower === 'jsdelivr' || lower === 'cdn') return 'jsdelivr';
    if (lower === 'github' || lower === 'direct' || lower === 'raw') return 'github';
    if (/^https:\/\//i.test(val) && isSafeRemoteSubscriptionUrl(val)) {
        const parsed = new URL(val);
        if (parsed.protocol === 'https:') {
            return val.endsWith('/') ? val : `${val}/`;
        }
    }
    return 'gh-proxy';
}

export function resolveRuleSetBaseUrls(rawMirror = 'gh-proxy') {
    const mode = normalizeRulesetMirror(rawMirror);
    const defaults = {
        singSite: SITE_RULE_SET_BASE_URL,
        singIp: IP_RULE_SET_BASE_URL,
        clashSite: CLASH_SITE_RULE_SET_BASE_URL,
        clashIp: CLASH_IP_RULE_SET_BASE_URL,
        surgeSite: SURGE_SITE_RULE_SET_BASEURL,
        surgeIp: SURGE_IP_RULE_SET_BASEURL
    };
    if (mode === 'gh-proxy') {
        return defaults;
    }

    const transform = (baseUrl) => {
        const ghUrl = extractGithubRawUrl(baseUrl);
        if (mode === 'github') return toRawGithubUserContent(ghUrl);
        if (mode === 'jsdelivr') return toJsDelivrCdn(ghUrl);
        return `${mode}${ghUrl}`;
    };

    return {
        singSite: transform(defaults.singSite),
        singIp: transform(defaults.singIp),
        clashSite: transform(defaults.clashSite),
        clashIp: transform(defaults.clashIp),
        surgeSite: transform(defaults.surgeSite),
        surgeIp: transform(defaults.surgeIp)
    };
}
