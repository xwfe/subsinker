import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';

/**
 * Update or insert `ADMIN_PASSWORD="..."` inside a `.dev.vars` text payload
 * while preserving all comments and other keys (`API_TOKEN`, `TURNSTILE_*`, etc.).
 */
export function upsertAdminPasswordInDevVars(existingText = '', newPassword = '') {
    const trimmed = String(newPassword || '').trim();
    if (!trimmed) {
        throw new Error('Password cannot be empty.');
    }
    if (/[\r\n"]/.test(trimmed)) {
        throw new Error('Password must not contain newline or double-quote characters.');
    }
    const line = `ADMIN_PASSWORD="${trimmed}"`;
    const normalized = String(existingText || '').replace(/\r\n/g, '\n');
    if (!normalized.trim()) {
        return `${line}\n`;
    }
    const lines = normalized.split('\n');
    let replaced = false;
    const updated = lines.map((rawLine) => {
        if (/^\s*ADMIN_PASSWORD\s*=/.test(rawLine)) {
            replaced = true;
            return line;
        }
        return rawLine;
    });
    if (!replaced) {
        if (updated[updated.length - 1] === '') {
            updated.splice(updated.length - 1, 0, line);
        } else {
            updated.push(line);
        }
    }
    const joined = updated.join('\n');
    return joined.endsWith('\n') ? joined : `${joined}\n`;
}

export function generateRandomAdminPassword(byteLength = 32) {
    return crypto.randomBytes(byteLength).toString('base64url');
}

function promptPasswordInteractive(promptText) {
    return new Promise((resolve, reject) => {
        if (!process.stdin.isTTY) {
            let buf = '';
            process.stdin.setEncoding('utf8');
            process.stdin.on('data', (chunk) => { buf += chunk; });
            process.stdin.on('end', () => resolve(buf.trim()));
            process.stdin.on('error', reject);
            return;
        }

        process.stdout.write(promptText);
        const rl = readline.createInterface({
            input: process.stdin,
            output: process.stdout,
            terminal: true
        });
        // Mask echoed characters after the initial prompt
        const origWrite = rl._writeToOutput;
        rl._writeToOutput = function _maskedWrite(str) {
            if (str.includes('\n') || str.includes('\r')) {
                origWrite.call(rl, '\n');
            }
        };
        rl.question('', (answer) => {
            rl.close();
            resolve(String(answer || '').trim());
        });
    });
}

async function main() {
    const args = process.argv.slice(2);
    const localOnly = args.includes('--local-only');
    const forceGenerate = args.includes('--generate');
    const configIdx = args.indexOf('--config');
    const configFile = configIdx >= 0 && args[configIdx + 1] ? args[configIdx + 1] : 'wrangler.private.toml';
    const nameIdx = args.indexOf('--name');
    const workerName = nameIdx >= 0 && args[nameIdx + 1] ? args[nameIdx + 1] : 'sub';

    let password = '';
    if (forceGenerate) {
        password = generateRandomAdminPassword(32);
    } else {
        const answer = await promptPasswordInteractive(
            localOnly
                ? '请输入要同步写入本地 .dev.vars 的管理员密码（直接回车则自动生成高强度随机密码）: '
                : '请输入新的管理员密码（直接回车则自动生成 32 字节高强度随机密码，并同时更新本地 .dev.vars 与线上 Cloudflare Secret）: '
        );
        password = answer || generateRandomAdminPassword(32);
    }

    const devVarsPath = path.resolve(process.cwd(), '.dev.vars');
    const existing = fs.existsSync(devVarsPath) ? fs.readFileSync(devVarsPath, 'utf8') : '';
    const nextContent = upsertAdminPasswordInDevVars(existing, password);
    fs.writeFileSync(devVarsPath, nextContent, { encoding: 'utf8', mode: 0o600 });
    try {
        fs.chmodSync(devVarsPath, 0o600);
    } catch {
        // Ignore chmod errors on non-POSIX filesystems
    }
    console.log(`✓ 已更新本地 .dev.vars (权限 0600)`);

    if (localOnly) {
        console.log('✓ --local-only 模式：仅同步本地 .dev.vars，未改动线上 Cloudflare Secret。');
        return;
    }

    if (!fs.existsSync(path.resolve(process.cwd(), configFile))) {
        console.warn(`! 未找到 ${configFile}，已完成本地 .dev.vars 更新，跳过线上 wrangler secret put。`);
        return;
    }

    console.log(`→ 正在同步推送新密码至 Cloudflare Worker (${workerName})…`);
    const npxBin = process.platform === 'win32' ? 'npx.cmd' : 'npx';
    const res = spawnSync(
        npxBin,
        ['wrangler', 'secret', 'put', 'ADMIN_PASSWORD', '--config', configFile, '--name', workerName],
        {
            input: `${password}\n`,
            stdio: ['pipe', 'inherit', 'inherit'],
            env: process.env
        }
    );
    if (res.status !== 0) {
        console.error('✗ 线上 wrangler secret put 失败，但本地 .dev.vars 已写入最新密码；请检查网络后重试 `npm run set-password`。');
        process.exit(res.status || 1);
    }
    console.log('✓ 本地 .dev.vars 与线上 Cloudflare Worker ADMIN_PASSWORD 已同步更新完成！');
}

const isMainModule = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname);
if (isMainModule) {
    main().catch((err) => {
        console.error('✗ 更新密码失败:', err.message || err);
        process.exit(1);
    });
}
