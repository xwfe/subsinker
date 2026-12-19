# Xuker

多协议异构代理订阅聚合与转换引擎（默认全中文界面与策略组）。支持将多个远程机场订阅、单节点分享链接与不同客户端的配置片段自由混贴，合并为一份干净的订阅地址，并**默认保留原始节点名称以便溯源**。

同一套代码可运行在 Cloudflare Workers、Node.js、Docker 与 Vercel 上，内置多重防爆破安全登录页、无损深层指纹去重、动态失效过滤、本机 Clash 直连测活、后台全链路存储去重与固定短链原址更新能力。

## 核心能力

- **顶部胶囊三工作区 + 虚拟路由架构（零请求瞬时切换、内存状态全共享）**：
  - **顶部固定导航栏与三工作区胶囊切换（`/` · `/converter` · `/rules`）**：居中提供**「订阅聚合（`/`）」**、**「格式互转（`/converter`）」**与**「规则与底包（`/rules`）」**三工作区胶囊分段导航（基于 `history.pushState` / `popstate` 零 Worker 请求秒切，同时支持直链 SSR 首屏渲染与容器宽度在 `max-w-5xl` / `max-w-7xl` 间自动伸缩）；右侧集中挂载**「操作历史」**（含记录计数与还原态高亮）、语言切换、深浅色切换及醒目**「退出」**按钮（配置 `ADMIN_PASSWORD` 或 `PRIVATE_MODE=true` 时自动启用）；「文档」与「GitHub」统一归入页脚；
  - **工作区 1 · 订阅聚合（`/`）**：工作台右上角提供全局**「节点体检」**与**「离线互转」**快捷入口；主编辑区默认展示 **18 行**（`402px`），紧随**「自定义（`clashMode = custom`）」**与**「纯净节点池（`clashMode = inline`）」**模式切换；**节点体检结果直接渲染在主工作台卡片（`#primary-workbench-card`）底部**，下方辅以精简的「当前生效策略摘要条」，不再堆叠冗长设置卡片；
  - **工作区 2 · 100% 纯浏览器离线双向格式互转（`/converter`）**：内置独立打包的本地互转引擎（`/assets/xuker-converter.js`，**0 Worker 请求、0 KV 消耗、0 节点密码上传或落盘**），提供宽屏双栏并排 CodeMirror 6 编辑器，支持 **12 种代理协议**与 **9 种目标格式**（`Clash Meta`、`Clash Legacy / Premium`、`Sing-Box`、`Surge 5`、`Loon`、`Quantumult X`、`Surfboard`、`URI 节点链接`、`Base64 订阅`）实时双向互转、**「完整可运行配置 / 仅节点段」**切换、**「⇄ 互换方向（配置 ↔ 链接）」**、目标内核协议兼容自动过滤与跳过明细横幅、离线文件下载，以及与「订阅聚合」内存体检池的**一键零请求导入 / 送回生成短链**联动；
  - **工作区 3 · 规则与底包（`/rules`）**：集中承载全局拉取头、节点去重/清洗过滤、多端分流规则集、`ruleset_mirror` 镜像源及自定义底包模板，所做调整实时同步应用于「订阅聚合」与「格式互转」；
  - **三层解耦拉取与清洗架构（单源独立策略 · 全局拉取清洗 · 输出封装互不干扰）**：
    1. **单源独立策略（`# @ua=...` 注释指令 + 节点体检可视化配置 + 跨源链式落地代理）**：每个输入源支持独立设置 `@ua`（含 `auto-retry` 遇到 403 自动轮换客户端 UA）、`@name`（源别名）、`@prefix` / `@suffix`（节点命名前后缀）、`@include` / `@exclude`（单源正则过滤）、`@dialer` / `@dialer-copy`（跨源链式前置代理，支持把机场专线节点作为静态住宅 IP / 自建落地源的前置跳板，自动映射为 Clash `dialer-proxy`、Sing-Box `detour` 与 Surge `underlying-proxy`，并在前置源掉线或协议不兼容时自动防直连漏 IP）、`@redirect=follow`（逐跳公网 HTTPS SSRF 校验的 3xx 重定向跟随；体检遇到 3xx 时还支持**一键替换为跳转新地址并自动注释原地址**）、`@headers`（安全自定义请求头）与 `@passthrough=provider`（生成带独立请求头与 `override.dialer-proxy` 的 Mihomo `proxy-providers` 交由本机 Clash 直连拉取），**绝不污染其他输入源**；
    2. **全局拉取与节点清洗（体检与所有输出模式共用）**：将「全局默认拉取头」（留空默认 `clash.meta`，绝不向上游机场泄露浏览器 `Mozilla/5.0` UA，同时与下游客户端 Sing-Box 版本 / Clash `.mrs` 识别完全解耦）提升至独立的共用配置层，在「节点体检」「自定义」「纯净节点池」中行为 100% 一致；
    3. **多端输出封装与无状态镜像加速**：切换「自定义」与「纯净节点池」仅决定最终输出格式与分流规则（支持 `ruleset_mirror` 一键切换 `gh-proxy` / `jsDelivr` / `GitHub Raw` 规则集镜像源，零 KV 写入）；全页底部仅保留唯一一个**「生成订阅」**主按钮与危险红色**「重置」**按钮；
  - **多机场流量/到期聚合预警 + 逐源/逐节点检视 + 客户端协议兼容提示 + 单节点离线二维码直享**：
    - **多机场 `subscription-userinfo` 聚合与 1970 防呆**：自动累加全部远程机场源的已用流量与总额度（兼容浮点字节计数），取最早有效到期时间（自动忽略 `expire=0` 避免客户端误显 `1970-01-01`），同时写入所有输出端响应头并在节点体检面板展示单源与汇总流量/到期预警徽标；
    - 在「节点体检」中点击任意一行**输入源**，即可原位展开该源的**节点情况**（含流量配额徽标）、**单源独立策略可视化表单**（含跨源 `@dialer` 候选自动补全）与输入源**详情 / 源码**；
    - 在单源节点列表或合并后的总**「节点清单」**中自动标注 `⛓` 链式跳板与**「部分端兼容」**协议提示（如 Surge 不支持 VLESS / AnyTLS / WireGuard，Sing-Box 与 Surge 不支持 SSR），点击**任意一个节点**即可基于体检内存缓存零请求展开 5 格式**节点源码**（**原始源码**、**Clash YAML**、**Sing-Box JSON**、**分享链接 URI** 与 **Surge**）；
    - 每个节点右侧均配备**「二维码」**快捷按钮（展开的节点源码栏同步提供**「分享二维码」**），纯浏览器离线渲染单节点分享 URI 矢量 SVG 二维码，支持手机/桌面客户端直接扫码导入单节点、复制单节点链接与下载 SVG；
    - 本地 Clash 内核连接、直推热加载与延迟探测统一合并进**「本机 Clash 测活」**面板。
- **Cloudflare Workers 免费版极致配额与 `<10ms CPU` 优化（零 `Error 1102` 超限、体检后操作零重复请求）**：
  - **后端 `<10ms` CPU 预算切片解析**：解析含上万条 `rules:` / `rule-providers:` 的大型机场 Clash YAML 时，在 `js-yaml` 解析前直接零分配切片剥离冗余规则段（400KB+ 双机场订阅解析 CPU 从 `~205ms` 降至 `<8ms`），配合预编译国家/地区正则缓存、`WeakMap` 节点指纹记忆化与 Isolate 级 45 秒短时上游抓取去重缓存，彻底消除 Cloudflare Workers Free 计划 `Worker exceeded resource limits`；
  - **前端体检缓存优先（零冗余 Worker / KV 请求）**：一次「节点体检」完成后，查看任意节点 5 格式源码、生成单节点分享二维码、切换去重/过滤提示节点开关、增删屏蔽规则/拉黑死节点、移除异常源（同步重算汇总流量）、调整单源 `@name`/`@prefix`/`@suffix`/`@include`/`@exclude`/`@dialer`/`@dialer-copy` 策略、在「纯净节点池」模式下点击「生成订阅」（免除重复 `/clash/validate`）或「直推本地内核热加载」（浏览器本地直出 YAML）均 **100% 在浏览器内存中即时完成，消耗 0 次 Worker 请求**（敏感节点载荷仅驻留内存，绝不写入 `localStorage`）；
  - **全输入纯注释变动无感忽略 + 发送 Worker 前极致清理压缩**：在主输入框、排除规则框、底包模板、自定义 JSONC 规则框及离线互转框中增删改任意注释（`#`、`//`、`;`、`/* ... */` 停用节点块）或空白行时，**不触发体检过期、不重置已生成订阅与短链、不丢失测活延迟缓存，并在浏览器本地自动重映射体检来源行号**；所有发送到 Worker 的请求（`/api/preview`、`/clash/validate`、生成订阅长短链查询串、`/config`）均在前端先行**极致剥离全部非指令注释、停用旧订阅 Token、空行与多余空白（JSONC 自动单行紧凑化）**，仅在「操作历史」中以 Gzip 压缩完整保留并还原原始注释（同一有效订阅修改注释不会产生重复历史条目）。
- **全编辑区本地打包 CodeMirror 6 套件**：全站 4 处编辑区域（18 行主输入源工作台、动态屏蔽节点规则框、基础配置模板与自定义 JSONC 规则框）均由本地单文件打包的 CodeMirror 6 驱动（`/assets/xuker-editor.js`，零外部 CDN 脚本依赖，`immutable` + `ETag/304` 强缓存），支持异构词法高亮、行号栏、`/* ... */` 与 `{}`/`[]`/YAML 代码折叠、深浅色自动同步、多步 `⌘Z`/`⌘⇧Z` 撤销重做及行号一键跳转。原生支持 `#`、`//`、`;` 单行/行尾注释与 `/* ... */` 多行块注释（快捷键 `⌘/` 或 `Ctrl+/`、`Shift+Alt+A` 或 `⌘⇧/`）。
- **后台全链路 KV 存储去重（零冗余空间占用）**：
  - **短链去重（`/shorten-v2`）**：对订阅查询参数做规范化排序与 SHA-256 反向索引（`xuker:shortlink:idx:*`），多次对相同订阅生成随机短链时直接复用已有安全短码（零新增 KV Key、零重复写入）；传入固定 `shortCode` 且内容未变时自动跳过冗余 `kv.put`；
  - **操作历史去重与前端缓存（`/api/snapshots`）**：按生成的有效订阅链接特征计算跨日期全局指纹，多次点击「生成订阅」若有效订阅未变，前端会话直接短路、后端零重复分配 `xuker:snapshots:item:*`；反复打开历史抽屉或还原同一历史记录均优先命中前端内存缓存；
  - **底包配置去重（`/config`）**：相同 JSON/YAML/INI 底包模板规范化后通过反向哈希复用同一 `configId`。
- **无损深层指纹去重与原始名称溯源**：完整比对全协议握手与路由参数（含 Reality `public-key`/`short-id`、SSR `protocol-param`/`obfs-param`、Hysteria2 `obfs`/`ports`、HTTP 自定义 `headers`、WireGuard 隧道 IP/`reserved` 等），自动防止「流量/到期提示假节点」吞噬真节点并保留跨地区 Anycast 标签。
- **动态与交互式双层失效清理**：短链拉取时动态剥离失联源、套餐到期占位假节点与动态屏蔽名单节点；工作台「节点体检 → 本机 Clash 测活」支持连接本地 `127.0.0.1:9090` / `:9097` 直推热加载并并发探测延迟，一键剔除手工死节点并将远程订阅内死节点加入动态屏蔽名单。
- **自动短链唤起与纯离线多模式二维码**：点击客户端导入或二维码时自动生成（或复用）固定短链防长 URL 截断；内置零外部请求的纯离线矢量二维码生成器，支持订阅直链与 `clash://` / `flclash://` / `mihomo://` 扫码唤起切换及 SVG 下载。
- **按日期倒序的操作历史与 Gzip 压缩同步**：仅在点击底部「生成订阅」产出最终订阅链接（及发布固定短链）时，自动将输入源与全部配置经 Web Streams `gzip` 压缩后同步至后端 KV（保留最近 50 条）；单纯的「节点体检」仅压缩记录在本机 `localStorage`（最多 30 条）。支持从顶部「操作历史」一键完整还原并在页面顶部醒目标注「当前为历史还原」状态。
- **多重防爆破私有工作台、一链通自适应短链与防探测保护**：配置 `ADMIN_PASSWORD`（或 `PRIVATE_MODE=true`）后提供专属中文 Web 登录页（本机 30 天免输密码 `HttpOnly` 签名会话，零浏览器原生弹窗、零 KV 额度消耗），内置纯矢量图形算术验证码、WebCrypto SHA-256 算力证明（PoW）、单次防重放、蜜罐防爬与 IP 5 次失败自动锁定冷却；支持 `/auto` 与 `/a/:code` 按客户端 `User-Agent` 自适应一链分发四端配置，可选开启**「仅允许代理客户端拉取（`client_only=true`）」**对普通浏览器与聊天软件链接预览爬虫静默返回 `404`，并支持**「轮换短码」**一键吊销旧短码与反向索引。

## 支持矩阵

| 维度 | 支持范围 |
| --- | --- |
| **输入协议 URI** | `vless`、`vmess`、`hy2` / `hysteria2`、`hysteria` (v1)、`trojan`、`ss`、`ssr`、`tuic`、`anytls`、`socks5` / `socks`、`http-proxy` / `https-proxy`、`wireguard` / `wg` |
| **输入配置与订阅** | `https://` 远程订阅、Base64 订阅块、Clash / Mihomo YAML、Sing-Box JSON / JSONC、Surge INI / 单行节点（含 `snell`） |
| **CodeMirror 6 编辑器** | 默认 18 行主工作台、行号栏、`/* */` 与 `{}`/`[]`/YAML 代码折叠、`#` `//` `;` `/* */` 注释快捷键（`⌘/`、`Shift+Alt+A`）、多步 `⌘Z` 撤销重做、体检行号一键跳转、1:1 保行号剥离 |
| **输出客户端格式** | 自适应一链通 (`/auto` · `/a/:code`，按 UA 自动识别全平台)、Clash Meta / Mihomo (`YAML`)、Clash Legacy / Premium (`/clash?clash_kernel=legacy` · `/k/:code`，自动过滤 VLESS/Hy2/TUIC/Reality 并回退 YAML 规则集)、Sing-Box (`JSON`，自动适配 1.11 / 1.12+ / 1.14+)、Surge 5 (`CONF`)、Loon (`/loon` · `/l/:code`)、Quantumult X (`/quanx` · `/q/:code`)、Surfboard (`/surfboard` · `/f/:code`)、Xray / V2Ray (`Base64` / `URI`) |
| **客户端一键唤起** | Clash Party / Clash Verge (`clash://`)、Mihomo Party (`mihomo://`)、FlClash (`flclash://`)、Sing-Box (`sing-box://`)、Surge (`surge:///`) |

## 两种聚合模式选型

| 模式 | 适用场景 | 输出特点 |
| --- | --- | --- |
| **自定义** (`custom`) | 需要同时导出 Clash (Meta & Legacy) / Sing-Box / Surge / Loon / Quantumult X / Surfboard / Xray 全平台订阅，或按需启用分流规则与底包定制 | 全端通用并按目标客户端内核自动剔除不支持的协议；未修改规则时采用最优默认策略（兼容旧版 `standard` 参数） |
| **纯净节点池** (`inline`) | 客户端本地已维护独立覆写脚本（如 `smart.js`），仅需服务端聚合干净节点池 | 全量展开并无损去重远程订阅与异构手工节点，剥离上游 DNS / TUN / 端口与冗余后台测速组 |

## 快速开始

### 1. 本地开发与预览

```bash
npm install

# Cloudflare Workers 本地运行时预览 (若 .dev.vars 配置了 ADMIN_PASSWORD 将自动启用私有登录与顶部退出按钮)
npm run dev -- --local --ip 127.0.0.1 --port 8787

# 或显式加载私有配置文件启动
npm run dev:private -- --local --ip 127.0.0.1 --port 8787

# 或使用 Node.js 运行时启动
npm run dev:node
```

### 2. Cloudflare Workers 私有部署与自定义域名绑定（推荐）

1. 创建专属 KV 命名空间并记录返回的 `id`：
   ```bash
   npx wrangler kv namespace create XUKER_KV
   ```
2. 复制私有配置模板并填入 KV `id`（如需绑定 Cloudflare 托管域名，可在 `routes` 中开启 `custom_domain = true`）：
   ```bash
   cp wrangler.private.example.toml wrangler.private.toml
   ```
   ```toml
   routes = [
     { pattern = "c.xdw.cc.cd", custom_domain = true }
   ]
   ```
3. 创建 `.dev.vars`（已被 Git 忽略）设置高强度管理员密码：
   ```dotenv
   ADMIN_PASSWORD="替换为高强度随机密码"
   ```
4. 运行测试并部署上线：
   ```bash
   npm test
   npx wrangler deploy --config wrangler.private.toml --name sub --secrets-file .dev.vars
   ```
   后续更新代码或域名路由配置时执行：
   ```bash
   npm run deploy:private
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
| `/`、`/converter`、`/rules` | `GET` | 三工作区 SSR 页面入口（订阅聚合 / 纯浏览器离线双向格式互转 / 规则与底包），页面内通过虚拟路由零请求切换 |
| `/auto`、`/clash`、`/singbox`、`/surge`、`/loon`、`/quanx`、`/surfboard`、`/xray` | `GET` | 按 `config`（及可选 `clash_kernel=legacy`、`filter_info_nodes`、`exclude`、`dedupe`、`client_only`、`ruleset_mirror`）实时生成对应客户端订阅（`/auto` 按 UA 自适应识别 Clash / Sing-Box / Surge / Loon / Quantumult X / Surfboard / URI，统一汇总回传多机场 `subscription-userinfo` 响应头） |
| `/clash/validate` | `POST` | 校验纯净节点池（`inline`）输入并返回有效节点数与过滤/去重统计 |
| `/api/preview` | `POST` | 节点体检接口：返回单源及汇总流量到期摘要（`trafficSummary`）、协议客户端兼容矩阵；传 `includeNodePayloads: true` 时单次返回内存级多格式节点载荷，支撑后续源码查看、单节点二维码、离线格式互转导入与过滤去重零请求本地完成 |
| `/api/preview/node-source` | `POST` | 单节点源码按需兜底接口（受私有工作台鉴权与防跨站保护）：当无前端体检内存载荷时，仅定向解析目标源并返回该单节点的 5 种格式源码 |
| `/api/snapshots`、`/api/snapshots/:id` | `GET` / `POST` / `DELETE` | 读取、压缩同步与删除后端操作历史记录（相同有效订阅链接跨日期自动去重，零冗余写入） |
| `/shorten-v2` | `POST` | 生成、复用、按 `shortCode` 原址更新固定短链，或通过 `revokeCode` + `forceRotate` 一键吊销旧短码并轮换新短码 |
| `/a/:code`、`/c/:code`、`/k/:code`、`/b/:code`、`/s/:code`、`/l/:code`、`/q/:code`、`/f/:code`、`/x/:code` | `GET` | 客户端只读固定短链（`/a` 自适应一链多端，`/c` Clash Meta，`/k` Clash Legacy，`/b` Sing-Box，`/s` Surge，`/l` Loon，`/q` Quantumult X，`/f` Surfboard，`/x` Xray；支持 `client_only=true` 静默拦截浏览器与预览爬虫） |
| `/resolve` | `GET` | 反解析全部同源短链前缀（`a/c/k/b/s/l/q/f/x`），供网页端自动回填历史配置与过滤规则 |
| `/assets/xuker-editor.js`、`/assets/xuker-converter.js` | `GET` | 本地打包的 CodeMirror 6 编辑器与纯浏览器离线双向格式互转引擎（带 `ETag/304` 与 `immutable` 强缓存） |
| `/auth/challenge`、`/auth/login`、`/auth/logout` | `GET` / `POST` | 私有模式下签发矢量验证码 + PoW 挑战、校验登录并管理 `HttpOnly` 签名会话 |

## 进阶文档

- [私有订阅聚合部署与安全防护指南](docs/private-deployment.md)
- [多源聚合、无损去重与失效订阅/节点动态清理指南](docs/smart-subscription.md)
- [客户端导入与订阅诊断常见问题排查指南](docs/troubleshooting.md)（含 FlClash `校验 TLS 证书` 报错、`HTTP 3xx` 迁移一键替换、`0 节点` 与 `超限` 诊断、`403` 机房拦截透传等）

## 致谢

本项目在早期演进中参考并致谢开源项目 [7Sageer/sublink-worker](https://github.com/7Sageer/sublink-worker)。

## 许可证

基于 [MIT License](LICENSE) 开源。仅供网络技术学习与个人合规配置管理使用。
