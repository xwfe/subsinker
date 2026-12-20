# 私有订阅聚合部署与安全防护指南

默认界面、自定义登录页、错误提示及生成的策略组名称全部默认使用简体中文；传入 `?lang=en-US` 可显式切换英文界面。

## 日常使用流程

多机场与本地 `smart.js` 配合时，建议先阅读 [多源聚合、无损去重与失效订阅/节点动态清理指南](smart-subscription.md)；若遇到客户端添加订阅提示 TLS 证书报错（如 FlClash `安全连接失败`）或节点体检 `3xx` / `403` / `0 节点` / `超限` 诊断，请参阅 [客户端导入与订阅诊断常见问题排查指南](troubleshooting.md)。

1. 浏览器打开部署域名（如 `https://c.xdw.cc.cd`），首次在专属 Web 登录页输入管理员密码并完成算术安全验证登录（默认勾选本机 30 天免输密码，采用无状态 `HttpOnly` 签名 Cookie，不弹浏览器原生 Basic Auth 弹窗）。登录后可点击顶部导航栏右侧的**「通行密钥」**一键绑定本机 Touch ID / Face ID / Windows Hello，此后即可在登录页**免输密码、免图形验证码与免 PoW 一键刷指纹/面容秒登**（日常 Passkey 登录 **0 KV 写入**）。顶部导航栏常驻**「操作历史」**（含只读 Diff 对比防误覆盖）、**「通行密钥」**与**「退出」**按钮。
2. 在「输入源」默认 **18 行**（`402px`）CodeMirror 6 编辑区中逐行或混合粘贴机场 `https://` 订阅、各协议单节点链接或 YAML / JSON / Surge 节点片段，并在下方选择**「自定义（`clashMode = custom`）」**或**「纯净节点池（`clashMode = inline`）」**。
3. 点击工作台右上角的**「节点体检」**：
   - **多机场流量/到期汇总、逐源独立策略与链式跳板**：体检头部与各输入源行自动汇总展示多机场剩余流量与最早到期日；点击**任意一行输入源**即可展开查看该源**节点情况**、配置**单源独立策略**（如 `@ua` / `@ua=auto-retry`、`@prefix`、`@include`、`@exclude`、`@dialer` / `@dialer-copy` 跨源链式跳板、`@redirect=follow` 或 `@passthrough=provider`；修改名称/前后缀/过滤/链式跳板时直接复用浏览器内存即时生效，零额外 Worker 请求）以及查看输入源**详情 / 源码**；
   - **逐节点兼容提示、零请求查看源码与单节点二维码分享**：节点行自动标注 `⛓` 链式关联与**「部分端兼容」**客户端支持提示；点击**任意一个节点**直接复用当次体检内存数据展开 **5 种格式节点源码**（原始源码、Clash YAML、Sing-Box JSON、分享链接 URI、Surge）；点击节点右侧的**「二维码」**（或源码工具栏中的**「分享二维码」**）即可离线生成矢量 SVG 二维码，方便手机或另一台设备直接扫码导入该单节点；
   - **本机 Clash 测活（合并本地内核）**：点击体检面板中的**「本机 Clash 测活」**即可展开本机 `127.0.0.1:9090` / `:9097` 控制面板，一站式执行「测试连接」、「直推本地内核热加载」（纯净节点池模式且体检缓存有效时直接在浏览器本地拼装 YAML 直推，不消耗 Worker 请求）与「开始测活」，随后可一键**「剔除实测死节点」**。
4. 顶部居中提供**「订阅聚合（`/`）· 格式互转（`/converter`）· 规则与底包（`/rules`）」**三工作区胶囊切换（`history.pushState` 零请求秒切）：
   - **「格式互转（`/converter`）」**：100% 纯浏览器离线双栏 CodeMirror 6 实时互转工作台（**0 Worker 请求、0 KV 消耗**），支持将节点分享链接、Base64 或完整 Clash / Sing-Box / Surge / Loon / Quantumult X 配置双向转换为 `Clash Meta`、`Clash Legacy / Premium`、`Sing-Box`、`Surge 5`、`Loon`、`Quantumult X`、`Surfboard`、`URI` 或 `Base64`（支持「完整配置 / 仅节点段」切换与「⇄ 互换方向」），也可一键零请求从「节点体检」内存池导入或送回「订阅聚合」发布固定短链；
   - **「规则与底包（`/rules`）」**：集中提供全局默认拉取头（默认 `clash.meta`，绝不透传浏览器 `Mozilla/5.0` UA）、动态过滤去重开关（体检后切换开关直接本地重算，零 Worker 请求）以及多端分流规则集、`ruleset_mirror` 无状态镜像切换与底包定制；「订阅聚合」首页仅保留清爽的当前生效策略摘要条、底部唯一的**「生成订阅」**主按钮与红色危险级**「重置」**按钮。
5. 生成订阅后，在「自定义」模式下同时提供**自适应一链通（`/a/:code`，按 UA 自动识别全平台客户端）**、常用四端（Clash Meta `/c`、Sing-Box `/b`、Surge `/s`、Xray `/x`）以及可一键展开的扩展专属端（**Loon `/l`、Quantumult X `/q`、Surfboard `/f`、Clash Legacy `/k`**），可按需勾选**「短链仅允许代理客户端拉取（防浏览器/聊天预览探测）」**，若短链不慎外泄可一键点击**「轮换短码」**立即作废旧链接并签发新短码。

## 首次部署、自定义域名与日常更新

1. 复制 `wrangler.private.example.toml` 为 `wrangler.private.toml`，将 `kv_namespaces` 中的 `id` 替换为你自己账户下的 Cloudflare KV ID，并在 `routes` 中绑定 Cloudflare 托管的自定义域名（例如 `c.xdw.cc.cd`）：

```toml
routes = [
  { pattern = "c.xdw.cc.cd", custom_domain = true }
]
```

> 说明：`custom_domain = true` 会在执行 `wrangler deploy` 时自动在你的 Cloudflare 域名下创建 Worker Custom Domain 路由与边缘 TLS 证书，无需手工添加 CNAME 记录。

2. 在本地新建 `.dev.vars`（已在 `.gitignore` 中忽略，建议权限设为 `600`）：

```dotenv
ADMIN_PASSWORD="使用密码管理器生成的高强度密码"
# 可选：为命令行脚本或 AI Agent（skills/subsinker/SKILL.md）签发独立受限 API 令牌
# API_TOKEN="可选的独立高熵随机令牌"
```

> 只要环境中配置了非空 `ADMIN_PASSWORD`（且未显式设置 `PRIVATE_MODE="false"`），本地 `npm run dev` 与线上运行时都会自动激活私有鉴权保护并在顶部导航栏渲染「通行密钥」与「退出」按钮。

3. 本地调试、测试与首次带密钥发布：

```bash
npm run dev:private -- --local --ip 127.0.0.1
npm test
npx wrangler deploy --config wrangler.private.toml --name sub --secrets-file .dev.vars
```

4. 日常代码或域名路由更新（保留线上已有 Secret，无需重复上传密码）：

```bash
npm test
npm run deploy:private
```

发布后可运行 `node scripts/smoke-profiles.mjs https://c.xdw.cc.cd` 使用纯虚构节点完成鉴权、纯净节点池及防覆盖保护验收。

## 多重防攻击与安全边界

开启私有模式后，后台默认启用多层级防爆破与防滥用保护（零 KV 写入开销）：

- **WebAuthn 通行密钥（Passkey）零 KV 写入免密登录**：基于原生 WebCrypto（`ES256` ECDSA P-256 / `Ed25519` / `RS256`）与无状态 HMAC-SHA256 挑战令牌实现硬件级公钥验签，仅在绑定/解绑设备时写入单个 KV 键（`subsinker:auth:passkeys:v1`，最多 10 台设备），**日常刷指纹/面容登录 0 次 KV `put` 写入**且强制校验 `rpIdHash`、同源 `Origin` 与 `UP`（User Present）标志位。
- **零外部 CDN 阻塞 SSR 首屏直出图形挑战 + WebCrypto PoW（默认免配即用）**：登录页采用独立自包含样式壳（不加载任何谷歌字体、外部图标库或大体积编辑器脚本，即使本机代理断网也能毫秒级秒开），并在服务端渲染（SSR）首屏 HTML 时**直接内联首张纯矢量算术 SVG 验证码**（无需等待二次请求）。
- **一次性防重放 + 蜜罐 + IP 自动锁定冷却**：每张验证码或 Passkey 挑战令牌提交一次即刻销毁防重放；内置隐藏蜜罐字段拦截自动填表脚本；同一客户端 IP 在 10 分钟内连续验证失败 **5 次**，自动临时锁定 **15 分钟**（返回 HTTP `429` 与 `Retry-After`）。
- **受限 `API_TOKEN` 与 AI Agent 自动化权限隔离**：配置 `API_TOKEN`（Node 环境亦支持 `SUBSINKER_API_TOKEN`）后，CLI 脚本或 AI 编程助手（详见 `skills/subsinker/SKILL.md`）可通过 `Authorization: Bearer <API_TOKEN>` 或 `X-API-Key: <API_TOKEN>` 直接调用 `/api/preview`、`/shorten-v2`、`/resolve`、`/config`、`/clash/validate` 及各端订阅生成接口而无需解算浏览器验证码；同时严格实行最小权限隔离，**禁止 `API_TOKEN` 访问 `/auth/*`（无法增删 Passkey 或换取浏览器 Cookie）及后台 HTML 页面（返回 `403`）**。
- **支持 Cloudflare Turnstile 官方无感挑战直接替代算术题**：在 Cloudflare 控制台免费创建 Turnstile 站点并配置 `TURNSTILE_SITE_KEY` 与 `TURNSTILE_SECRET_KEY` 后，登录页**自动隐藏算术验证码与 PoW，直接由 Cloudflare 官方托管挑战接管**（绝大多数场景无感自动通过或单次勾选即可登录）；若直连极端网络下 CF 挑战组件加载受阻，界面提供一键切换内置离线验证码兜底（如需彻底禁用离线兜底可设 `TURNSTILE_STRICT="true"`）。若改用 Cloudflare 控制台 **WAF 托管质询（Managed Challenge）**，务必仅匹配 `/`、`/converter`、`/rules`、`/auth/*` 管理路径并排除 `/[abcxslqfk]/*` 短链路径，避免代理客户端后台更新订阅时被 CF HTML 质询页拦截。
- **跨站写入拦截、请求体限流与 SSRF 防护**：浏览器 Cookie 会话下的所有 `POST` / `DELETE` 写接口强制校验同源 `Origin` / `Sec-Fetch-Site` 与 `application/json`，限制请求体体积上限；远程订阅（及单层嵌套 `proxy-providers`）抓取统一拦截本机回环、私有局域网段、链路本地地址与 URL 内嵌账号密码，跨域名子订阅自动剥离自定义 `@headers` 防止凭据泄漏。
- **客户端只读短链、一链通自适应与防探测轮换**：`/a/:code`（按客户端 `User-Agent` 自适应输出 Clash / Sing-Box / Surge / Loon / Quantumult X / Surfboard / Xray）与 `/c/:code`、`/k/:code`（Clash Legacy）、`/b/:code`、`/s/:code`、`/l/:code`（Loon）、`/q/:code`（Quantumult X）、`/f/:code`（Surfboard）、`/x/:code`（强制 24–128 位随机字符）供客户端免登录只读拉取，服务端内部直出配置并返回 `Cache-Control: no-store`，绝不暴露上游订阅 URL。开启 `client_only=true` 后，普通浏览器（`Mozilla/5.0`）及 Telegram / 微信 / Slack / Discord 等链接预览爬虫访问短链将直接收到静默 `404 Not Found`；一旦怀疑短链泄露，可在面板点击**「轮换短码」**物理删除旧短码与 SHA-256 反向索引，旧链接即刻永久失效。

## 忘记或轮换管理员密码（本地 `.dev.vars` 与线上双端同步）

> 注意：直接执行 `npx wrangler secret put ADMIN_PASSWORD` **只会单向修改 Cloudflare 云端密钥，不会回写本地 `.dev.vars`**（会导致本地调试或冒烟脚本仍读到旧密码）。请优先使用内置同步脚本：

- **一键同时更新本地 `.dev.vars`（`0600`）与线上 Cloudflare Worker 密码（支持自定义输入或直接回车自动生成高强度随机密码）**：
  ```bash
  npm run set-password
  ```
  执行后线上立即生效，所有旧的浏览器 `HttpOnly` 登录会话自动吊销失效，同时本地 `.dev.vars` 保持完全一致。
- **若刚通过 `wrangler secret put` 单独修改过线上密码，仅需将新密码补写回本地 `.dev.vars`**：
  ```bash
  npm run set-password -- --local-only
  ```
- **查看本机已保存的部署密码**：在仓库根目录执行 `cat .dev.vars` 即可查看 `ADMIN_PASSWORD`。
