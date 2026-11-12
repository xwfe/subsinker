import policy from './smart-policy.json';
import yaml from 'js-yaml';
import { collectInlineProxies } from './inlineClash.js';
import { ClashConfigBuilder } from '../builders/ClashConfigBuilder.js';
import { InvalidConfigError } from '../services/errors.js';

const BUILTIN = new Set(['DIRECT', 'REJECT', 'REJECT-DROP', 'PASS', 'GLOBAL']);
const INFO = new RegExp(policy.infoPattern, 'i');
const RESIDENTIAL = new RegExp(policy.residentialPattern, 'i');
const GROUP_DEFAULTS = {
    url: 'https://www.gstatic.com/generate_204', interval: 300,
    timeout: 10000, lazy: false, 'max-failed-times': 3
};

export function validateReferences(config) {
    const entries = [...(config.proxies || []), ...(config['proxy-groups'] || [])];
    const byName = new Map();
    for (const entry of entries) {
        if (BUILTIN.has(entry.name) || byName.has(entry.name)) throw new InvalidConfigError('配置存在保留名称或重名。');
        byName.set(entry.name, entry);
    }
    const visiting = new Set();
    const visited = new Set();
    const visit = name => {
        if (BUILTIN.has(name) || visited.has(name)) return;
        if (!byName.has(name)) throw new InvalidConfigError('配置存在未定义的代理引用。');
        if (visiting.has(name)) throw new InvalidConfigError('配置存在代理链循环。');
        visiting.add(name);
        const entry = byName.get(name);
        for (const member of entry.proxies || []) visit(member);
        if (entry['dialer-proxy']) visit(entry['dialer-proxy']);
        visiting.delete(name);
        visited.add(name);
    };
    for (const name of byName.keys()) visit(name);
    for (const rule of config.rules || []) {
        const parts = rule.split(',').map(part => part.trim());
        if (parts[0] === 'RULE-SET' && !config['rule-providers']?.[parts[1]]) {
            throw new InvalidConfigError('配置存在未定义的规则集。');
        }
        visit(parts[0] === 'MATCH' ? parts[1] : parts[2]);
    }
}

function createSmartGroups(proxies) {
    // Airport-provided names never constitute trusted residential identity.
    const ordinary = proxies.filter(proxy => !INFO.test(proxy.name) && !RESIDENTIAL.test(proxy.name));
    if (!ordinary.length) throw new InvalidConfigError('没有可自动使用的机场节点，拒绝回退到直连。');
    const names = ordinary.map(proxy => proxy.name);
    const definitions = policy.groups;
    const expanded = new Map();
    function expand(name) {
        if (expanded.has(name)) return expanded.get(name);
        const definition = definitions[name];
        if (!definition) return [];
        const include = definition.filter ? new RegExp(definition.filter, 'i') : null;
        const exclude = definition['exclude-filter'] ? new RegExp(definition['exclude-filter'], 'i') : null;
        const members = include ? names.filter(node => include.test(node) && !(exclude?.test(node))) : [];
        for (const member of definition.proxies || []) {
            if (BUILTIN.has(member)) members.push(member);
            else if (!definition.keepRefs) members.push(...expand(member));
        }
        const result = [...new Set(members)];
        expanded.set(name, result);
        return result;
    }
    const active = new Set(Object.keys(definitions).filter(name => expand(name).length || definitions[name].keepRefs));
    for (const rule of policy.rules) {
        const parts = rule.split(',');
        const target = parts[0] === 'MATCH' ? parts[1] : parts[2];
        if (definitions[target]) active.add(target);
    }
    const groups = [];
    for (const [name, definition] of Object.entries(definitions)) {
        if (!active.has(name)) continue;
        const { filter, 'exclude-filter': exclude, keepRefs, ...options } = definition;
        let members = keepRefs
            ? (options.proxies || []).filter(member => BUILTIN.has(member) || active.has(member))
            : expand(name);
        const empty = !members.length;
        if (empty) members = ['REJECT'];
        groups.push({ ...GROUP_DEFAULTS, ...options, name,
            type: empty ? 'select' : options.type || (filter ? 'url-test' : 'select'), proxies: members });
    }
    const upstreamPattern = new RegExp(policy.upstreamPattern, 'i');
    const upstream = names.filter(name => upstreamPattern.test(name));
    groups.unshift(
        { name: '🚀 全部节点', type: 'select', proxies: ['AUTO', ...names, 'REJECT'] },
        // Credentials remain local; no name-based trust or automatic airport fallback.
        { name: '住宅出口', type: 'select', proxies: ['REJECT'] },
        { ...GROUP_DEFAULTS, name: '前置-亚洲', type: upstream.length ? 'url-test' : 'select',
            tolerance: 200, proxies: upstream.length ? upstream : ['REJECT'] }
    );
    return groups;
}

export async function buildClashProfile(input, mode) {
    if (!['inline', 'smart'].includes(mode)) throw new InvalidConfigError('未知的 Clash 生成模式。');
    const { proxies, warnings } = await collectInlineProxies(input);
    let config;
    if (mode === 'smart') {
        config = {
            mode: 'rule', proxies, 'proxy-groups': createSmartGroups(proxies),
            'rule-providers': structuredClone(policy.providers), rules: [...policy.rules]
        };
        warnings.push('住宅出口尚未注入：AI 与账号类流量默认阻断；不迁移本机凭据，也不回退到机场。');
    } else {
        const builder = new ClashConfigBuilder('', [], [], { proxies, 'proxy-groups': [] }, 'zh-CN');
        builder.addSelectors();
        config = yaml.load(builder.formatConfig());
        config.mode = 'rule';
    }
    validateReferences(config);
    const comment = mode === 'smart'
        ? `# smart.js public policy ${policy.source.commit}; client owns DNS/TUN/listeners.\n# Fixed residential exit is REJECT until explicitly configured locally.\n`
        : '# Full inline nodes; apply your local smart.js override only to this mode.\n';
    const notices = warnings.map(warning => `# Source notice: ${warning}\n`).join('');
    return { config, warnings, yaml: comment + notices + yaml.dump(config, { noRefs: true }), mode,
        nodeCount: proxies.length, policyRevision: mode === 'smart' ? policy.source.commit : null };
}
