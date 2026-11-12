import fs from 'node:fs';
import crypto from 'node:crypto';
import vm from 'node:vm';

// This is an offline build step, never a Worker request-time script loader.
const commit = '433b5fadbaf11deb1c03a0345de77845ac853e51';
const blob = '03254a171b6061dd92332bdb314a2ccc09fe0b47';
const source = fs.readFileSync('.upstreams/smart.source.js', 'utf8');
const actual = crypto.createHash('sha1').update(`blob ${Buffer.byteLength(source)}\0`).update(source).digest('hex');
if (actual !== blob) throw new Error('Unreviewed smart.js source; review and pin the new version first.');
const data = JSON.parse(vm.runInNewContext(`${source}\n
FLCLASH_MODE = true;
JSON.stringify({ groups: smartGroups, rules: getRules(), providers: ruleProviders,
    infoPattern: INFO_NODE_PATTERN, residentialPattern: RESIDENTIAL.nodePattern,
    upstreamPattern: RESIDENTIAL.upstream.filter });`, {}, { timeout: 1000 }));
for (const group of Object.values(data.groups)) delete group.icon;
for (const provider of Object.values(data.providers)) {
    provider.url = provider.url
        .replace('https://raw.githubusercontent.com/uxiew/easy_proxy_rules/refs/heads/main/',
            `https://raw.githubusercontent.com/uxiew/easy_proxy_rules/${commit}/`)
        .replace('https://cdn.jsdmirror.com/gh/Loyalsoldier/clash-rules@release/',
            'https://raw.githubusercontent.com/Loyalsoldier/clash-rules/release/')
        .replace('https://cdn.jsdmirror.com/gh/ACL4SSR/ACL4SSR/',
            'https://raw.githubusercontent.com/ACL4SSR/ACL4SSR/master/');
}
data.rules = data.rules.map(rule => rule.split(',').map(part => part.trim()).join(','));
const artifact = { source: { repository: 'uxiew/easy_proxy_rules', commit, blob }, ...data };
fs.mkdirSync('src/profiles', { recursive: true });
fs.writeFileSync('src/profiles/smart-policy.json', JSON.stringify(artifact, null, 2) + '\n');
console.log(JSON.stringify({ commit, groups: Object.keys(data.groups).length, rules: data.rules.length,
    providers: Object.keys(data.providers).length }));
