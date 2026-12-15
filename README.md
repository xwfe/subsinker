# Xuker

多协议异构代理订阅聚合与转换引擎。支持将多个远程机场订阅、单节点分享链接与不同客户端的配置片段自由混贴，合并为一份干净的订阅地址，并**默认保留原始节点名称以便溯源**。

同一套代码可运行在 Cloudflare Workers、Node.js、Docker 与 Vercel 上，内置私有管理鉴权与固定短链原址更新能力。

## 核心能力

- **异构多源自由混贴**：同一个输入框内可同时粘贴多条 `https://` 远程订阅、单节点 URI、独立 Base64 订阅块、Clash YAML 节点片段、Sing-Box JSON 出站对象与 Surge 节点行。
- **保留原始节点名好溯源**：合并后维持节点原有名称不变，方便直接识别来源机场或自建机器；仅当不同来源出现同名节点冲突时自动追加 ` 2`、` 3` 消歧。
- **固定短链原址更新**：四种客户端格式共享一次 KV 写入，生成固定短链导入客户端后，后续增删节点沿用同一短链代码重新发布即可，客户端无需重新绑订阅。
- **脱敏预览与兼容诊断**：内置合并节点概览面板，实时统计有效节点数、协议分布、地区分布与跨端兼容提示，不回显服务器 IP、密码或订阅 Token。
- **私有安全边界**：开启 `PRIVATE_MODE=true` 后，管理页与转换/预览/写入接口强制 Basic 认证与同源校验；只读短链 `/c/:code` 等供客户端免密拉取，不暴露上游原始订阅凭据。

## 支持矩阵

| 维度 | 支持范围 |
| --- | --- |
| **输入协议 URI** | `vless`、`vmess`、`hy2` / `hysteria2`、`hysteria` (v1)、`trojan`、`ss`、`ssr`、`tuic`、`anytls`、`socks5` / `socks`、`http-proxy` / `https-proxy`、`wireguard` / `wg` |
| **输入配置与订阅** | `https://` 远程订阅、Base64 订阅块、Clash / Mihomo YAML、Sing-Box JSON、Surge INI / 单行节点（含 `snell`） |
| **输出客户端格式** | Clash / Mihomo (`YAML`)、Sing-Box (`JSON`，自动适配 1.11 / 1.12+ / 1.14+)、Surge (`CONF`)、Xray / V2Ray (`Base64 URI`) |

## 三种聚合模式选型

| 模式 | 适用场景 | 输出特点 |
| --- | --- | --- |
| **标准多端转换** | 需要同时导出 Clash / Sing-Box / Surge / Xray 订阅，或使用自定义分流规则集 | 四端通用；可选「合并展开远程订阅节点」将远程 YAML 展开为内联节点 |
| **完整节点池** | 客户端本地已维护 `smart.js` 等覆写脚本，仅需服务端聚合干净节点 | 全量展开远程订阅与手工异构节点，剥离上游 DNS / TUN / 端口配置 |
| **统一分流 (Smart)** | 桌面端与手机端共用同一套分流策略，开箱即用 | 完整展开多源节点 + 内置固定版本公共分流规则，严格隔离未配置的住宅出口 |

## 快速开始

### 1. 本地开发与预览

```bash
npm install

# Cloudflare Workers 本地运行时预览 (默认 127.0.0.1:8787)
npm run dev -- --local --ip 127.0.0.1 --port 8787

# 或使用 Node.js 运行时启动
npm run dev:node
```

### 2. Cloudflare Workers 私有部署（推荐）

1. 创建专属 KV 命名空间并记录返回的 `id`：
   ```bash
   npx wrangler kv namespace create XUKER_KV
   ```
2. 复制私有配置模板并填入上面的 KV `id`：
   ```bash
   cp wrangler.private.example.toml wrangler.private.toml
   ```
3. 创建 `.dev.vars`（已被 Git 忽略）设置至少 32 位随机管理员密码：
   ```dotenv
   ADMIN_PASSWORD="替换为高强度随机密码"
   ```
4. 运行测试并部署上线：
   ```bash
   npm test
   npx wrangler deploy --config wrangler.private.toml --secrets-file .dev.vars
   ```
   后续仅更新代码时保留线上 Secret 即可：
   ```bash
   npx wrangler deploy --config wrangler.private.toml --keep-vars
   ```

### 3. Docker / Node.js 部署

```bash
# Docker Compose（含 Redis 持久化短链与配置）
docker compose up -d

# 纯 Node.js 构建与运行（支持通过 REDIS_URL 接入 Redis，未配置时回退内存存储）
npm run build:node && PORT=8787 node dist/node-server.cjs
```

## 常用接口速查

| 路径 | 方法 | 说明 |
| --- | --- | --- |
| `/clash`、`/singbox`、`/surge`、`/xray` | `GET` | 按 `config` 查询参数实时生成对应客户端订阅 |
| `/api/preview` | `POST` | 解析混合输入并返回脱敏的节点总数、协议/地区统计与兼容诊断 |
| `/shorten-v2` | `POST` | 生成或按 `shortCode` 原址更新固定短链 |
| `/c/:code`、`/b/:code`、`/s/:code`、`/x/:code` | `GET` | 客户端只读固定短链（分别对应 Clash、Sing-Box、Surge、Xray） |
| `/resolve` | `GET` | 反解析短链，供网页端自动回填历史配置 |

## 进阶文档

- [私有部署与安全边界说明](docs/private-deployment.md)
- [多机场聚合与 Smart 分流模式指南](docs/smart-subscription.md)

## 致谢

本项目在早期演进中参考并致谢开源项目 [7Sageer/sublink-worker](https://github.com/7Sageer/sublink-worker)。

## 许可证

基于 [MIT License](LICENSE) 开源。仅供网络技术学习与个人合规配置管理使用。
