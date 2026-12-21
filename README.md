# SubSinker

多协议异构代理订阅聚合、行级节点体检与纯浏览器离线格式互转引擎。支持将多个远程机场订阅、单节点分享链接与 YAML / JSON / INI 配置片段自由混贴，默认置顶**「纯净节点池」**并保留原始节点名称以便溯源。

同一套代码可运行在 **Cloudflare Workers**、**Docker**、**Node.js** 与 **Vercel** 上，内置 WebAuthn Passkey 免密登录、固定短链原址更新、全链路 KV 去重及大配置 `<10ms` CPU 预切片解析（兼容 Cloudflare Workers Free 计划）。

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://dash.cloudflare.com/?to=/:account/workers-and-pages)

> 一键部署至 Cloudflare Workers：连接仓库后系统将自动识别 `wrangler.toml` 与 `package.json` 创建并绑定 `SUBSINKER_KV` 命名空间，填入 `ADMIN_PASSWORD` 即自动开启私有访问保护、Passkey 通行密钥与防枚举短链（公开仓库也可直接绑定官方 [Deploy to Cloudflare 按钮](https://developers.cloudflare.com/workers/platform/deploy-buttons/) `?url=<仓库地址>` 参数实现单链接一键克隆部署）。

## 界面预览

### 1. 订阅聚合工作台 · 行级单源体检插件与节点 IP 纯净度探查
编辑器内每条订阅或节点右侧均挂载独立 **`体检`** 按钮，无需每次全量拉取；体检清单支持逐节点点击 **`IP 质量`**（联合 Cloudflare DoH、`ip.sb` 与 `ipx.al`）探查连接 IP、ASN/ISP、纯净度评分、家宽/机房/伪家宽属性、原生/广播判定及 DNSBL 黑名单记录。

![SubSinker 订阅聚合与节点 IP 质量探查](docs/images/workbench-hub.png)

### 2. 体检执行期间输入区防误改锁定遮罩
无论是点击行内单源 `体检`、右上角全量 `节点体检` 还是单源策略写回重检，输入源区域均自动覆盖毛玻璃遮罩并锁定编辑操作，直至体检完成。

![体检期间输入源遮罩锁定](docs/images/workbench-lock.png)

### 3. 100% 纯浏览器离线双向格式互转（`/converter`）
独立打包的本地互转引擎（0 云端请求、0 节点凭据上传），支持与聚合体检内存池一键双向流转及 9 种客户端目标格式实时转换。

![纯浏览器离线双向格式互转工作台](docs/images/offline-converter.png)

## 核心特性

- **三工作区零请求切换**：顶部胶囊在「订阅聚合 (`/`)」、「格式互转 (`/converter`)」与「规则与底包 (`/rules`)」间瞬时切换，「纯净节点池 (`inline`)」默认置顶选中。
- **行级单源体检 & 自动遮罩锁定**：CodeMirror 6 编辑器精准识别每条远程订阅、单行分享链接、Surge 节点与 YAML 节点块并渲染行尾 `体检` 按钮；体检期间自动遮罩锁定输入区，防止并发编辑串行号。
- **逐节点 IP 质量与纯净度探查**：一键通过 Cloudflare DoH + `ip.sb` + `ipx.al` 探查节点 IP 归属地、自治系统（ASN）、纯净度评分（0–100）、家宽/机房/伪家宽识别、原生/广播 IP 与 DNSBL 命中统计（5 分钟内存缓存 + 严格防 SSRF 内网拦截）。
- **单源独立策略与链式落地代理**：支持 `# @name`、`@ua`（含 403 自动轮换）、`@prefix` / `@suffix`、`@replace`、`@rename`（含 `$DupIndex`）、`@include` / `@exclude`、`@expand-providers`（嵌套 `proxy-providers` 安全展开）、`@dialer`（跨源链式跳板）与 `@passthrough=provider`。
- **现代协议无损往返与深层指纹去重**：完整支持 `VLESS`（`XHTTP` / `ECH` / `Reality pqv`）、`VMess`、`Hysteria2` / `Hysteria`、`Trojan`、`SS` / `SSR`、`TUIC`、`AnyTLS`、`Snell`、`WireGuard`、`SOCKS5` / `HTTP` 及 Mihomo 专属 `mieru` / `sudoku` / `masque`。
- **本机 Clash 测活与离线二维码**：支持连接本地 Clash 控制端口热加载与并发测延迟，一键剔除或拉黑死节点；内置零外部请求的离线矢量 SVG 二维码（支持订阅唤起与单节点直享）。
- **私有安全与极省配额**：支持 WebAuthn Passkey（0 KV 写入免验证码登录）、算术矢量验证码 + SHA-256 PoW 防爆破、受限 `API_TOKEN`（供 CLI / AI Agent 调用）、Gzip 压缩操作历史（带只读行级 Diff 防覆盖）与短链 SHA-256 反向去重。

## 支持矩阵

| 维度 | 支持范围 |
| --- | --- |
| **输入协议** | `vless`（含 `XHTTP` / `ECH` / `Reality`）、`vmess`、`hy2` / `hysteria2`、`hysteria`、`trojan`、`ss`、`ssr`、`tuic`、`anytls`、`snell`、`wireguard`、`socks5`、`http(s)` |
| **输入源形态** | 远程 HTTPS 订阅（含单层 `proxy-providers` 展开）、Base64 订阅、Clash / Mihomo YAML、Sing-Box JSON / JSONC、Surge INI / 单行节点 |
| **输出格式** | 自适应一链通 (`/auto` · `/a/:code`)、Clash Meta (`/clash` · `/c/:code`)、Clash Legacy (`/k/:code`)、Sing-Box (`/singbox` · `/b/:code`)、Surge 5 (`/surge` · `/s/:code`)、Loon (`/loon` · `/l/:code`)、Quantumult X (`/quanx` · `/q/:code`)、Surfboard (`/surfboard` · `/f/:code`)、Xray / Base64 (`/xray` · `/x/:code`) |
| **客户端导入** | Clash Party / Clash Verge、Mihomo Party、FlClash、Sing-Box、Surge 一键协议唤起与纯离线矢量 SVG 二维码扫码 |

## 快速部署

### 方式一：一键部署到 Cloudflare Workers（推荐）

点击页首 **Deploy to Cloudflare** 按钮（或在 Cloudflare 控制台创建 Workers 应用并连接你的 GitHub 仓库），系统将自动创建 `SUBSINKER_KV` 并完成构建上线；在环境变量中填写 `ADMIN_PASSWORD` 即可启用私有工作台保护。

### 方式二：Wrangler CLI 私有部署与自定义域名

```bash
npm install

# 1. 创建专属 KV 命名空间并记录返回的 id
npx wrangler kv namespace create SUBSINKER_KV

# 2. 复制私有配置模板，填入 KV id 与可选自定义域名 (routes.custom_domain = true)
cp wrangler.private.example.toml wrangler.private.toml

# 3. 配置管理员密码（.dev.vars 已被 Git 忽略；网页端修改密码时本地开发模式下也会自动同步）
cp .dev.vars.example .dev.vars

# 4. 运行测试并部署
npm test
npx wrangler deploy --config wrangler.private.toml --name sub --secrets-file .dev.vars
```

后续更新代码可直接执行 `npm run deploy:private`。

### 方式三：本地开发、Docker 与 Node.js

```bash
# Cloudflare Workers 本地预览
npm run dev -- --local --ip 127.0.0.1 --port 8787

# Docker Compose（含 Redis 持久化短链、底包与操作历史）
docker compose up -d

# 纯 Node.js 构建与运行（可选通过 REDIS_URL 接入 Redis）
npm run build:node && PORT=8787 node dist/node-server.cjs
```

## 常用接口速查

| 路径 | 方法 | 说明 |
| --- | --- | --- |
| `/`、`/converter`、`/rules` | `GET` | 三工作区 SSR 入口（订阅聚合 / 离线格式互转 / 规则与底包），前端虚拟路由零请求切换 |
| `/auto`、`/clash`、`/singbox`、`/surge`、`/loon`、`/quanx`、`/surfboard`、`/xray` | `GET` | 实时生成对应客户端订阅并汇总多机场 `subscription-userinfo` 流量与到期响应头 |
| `/a/:code`、`/c/:code`、`/k/:code`、`/b/:code`、`/s/:code`、`/l/:code`、`/q/:code`、`/f/:code`、`/x/:code` | `GET` | 各客户端固定短链（支持 `client_only=true` 静默拦截浏览器与预览爬虫） |
| `/api/preview` | `POST` | 全量或单源节点体检：返回源诊断、汇总流量摘要与内存级多格式节点载荷 |
| `/api/ip-probe` | `POST` | 节点 IP 质量探查：联合 Cloudflare DoH、`ip.sb` 与 `ipx.al` 返回地理位置、ASN 与纯净度报告 |
| `/shorten-v2`、`/resolve` | `POST` / `GET` | 生成、SHA-256 去重复用、原址更新或轮换吊销短链；反解析同源短链回填配置 |
| `/api/snapshots`、`/config` | `GET` / `POST` / `DELETE` | Gzip 压缩操作历史同步管理与自定义底包模板持久化 |
| `/auth/*` | `GET` / `POST` / `DELETE` | 管理员会话登录、WebAuthn Passkey 免密登录与设备凭证管理 |

## 进阶文档

- [私有部署与安全防护指南](docs/private-deployment.md)（Passkey 免密登录、自定义域名、`API_TOKEN` 配置）
- [多源聚合、单源指令与失效清理指南](docs/smart-subscription.md)
- [客户端导入与常见故障排查](docs/troubleshooting.md)（TLS 证书报错、3xx 订阅迁移、403 机房拦截透传等）
- [AI Agent 便携技能说明](skills/subsinker/SKILL.md)

## 致谢与许可证

早期演进参考并致谢 [7Sageer/sublink-worker](https://github.com/7Sageer/sublink-worker)。基于 [MIT License](LICENSE) 开源，仅供网络技术学习与个人合规配置管理使用。
