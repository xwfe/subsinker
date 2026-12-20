# AGENTS.md

## 协作偏好

- 用中文回复；代码注释用英文，注释写 why 不写 how。
- 简洁直接，不要多余总结和解释；除非存在高风险或信息缺口，直接写代码。
- 函数式优先，TS/JS 中避免 OOP；新功能优先复用或重构现有代码。
- 遵循 KISS、DRY 原则；从第一性原理解构问题，警惕 XY 问题。
- 发现不合理的需求或方向要立即指出，不奉承。
- 文档中的日期一律使用不带时区后缀的 `YYYY-MM-DD`。

## 项目概览

Subsinker 是多平台异构代理订阅聚合与转换引擎（界面、登录页、提示与输出策略组名全局默认简体中文 `zh-CN`）：支持将远程 HTTPS 订阅、各类协议 URI（VLESS / VMess / Hysteria2 / Hysteria v1 / Trojan / Shadowsocks / SSR / TUIC / AnyTLS / SOCKS5 / HTTP-Proxy / WireGuard）以及内联 Clash YAML / Sing-Box JSON / Surge / Base64 片段合并转换为客户端配置（Clash/Mihomo、Sing-Box、Surge、Xray），默认保留原始节点名称以便溯源。同一份代码可运行在 Cloudflare Workers / Node.js / Vercel / Docker 上。技术栈：Hono（Web/JSX SSR）+ Alpine.js + Vitest + Wrangler + esbuild + ioredis。

## 常用命令

- `npm run dev` — Wrangler 本地开发（Cloudflare Workers 入口）
- `npm run dev:node` — esbuild bundle + 启动 Node.js server
- `npm test` — Vitest（基于 `@cloudflare/vitest-pool-workers`，依赖 `wrangler.toml`）
- `npx vitest test/<file>.test.js` — 跑单个测试文件
- `npm run build` — Vercel 构建（输出到 `dist/vercel/`）
- `npm run build:node` — Node/Docker 单文件构建（输出到 `dist/node-server.cjs`）
- `npm run deploy:private` — Cloudflare Workers 私有实例代码更新（`--config wrangler.private.toml --name sub --keep-vars`）

无 ESLint/Prettier/Biome 配置，未启用自动格式化。

## 多运行时架构与私有安全防护

入口分平台：`src/worker.jsx`（Cloudflare）、`src/platforms/node-server.js`（Node/Docker）、`api/index.js`（Vercel）。三者都通过 `createApp(runtime)`（`src/app/createApp.jsx`）创建同一个 Hono app。

- `src/runtime/{cloudflare,node,vercel}.js` 提供平台适配，`src/runtime/runtimeConfig.js` 规范化 KV、资源获取、日志与安全配置。
- `src/app/privateAccess.js` + `src/components/LoginPage.jsx` 提供 `PRIVATE_MODE=true` 多层防爆破保护：自定义中文登录页（不发 `WWW-Authenticate` 避免浏览器原生弹窗）、纯矢量 `<path>` 算术验证码（`GET /auth/challenge`，零 `<text>` 标签防爬虫提取）、WebCrypto SHA-256 工作量证明（PoW）、一次性 Nonce 防重放、隐藏蜜罐、按 `CF-Connecting-IP` 5 次失败锁定 15 分钟（`429`）、请求体体积限流、可选 Cloudflare Turnstile，以及 30 天无状态 `HttpOnly` HMAC-SHA256 会话 Cookie（零 KV 写入，兼容 CLI `Authorization: Basic`）。

## KV 存储抽象

统一接口：`get(key)`、`put(key, value, options)`、`delete(key)`。实现：`CloudflareKVAdapter`、`RedisKVAdapter`（ioredis）、`UpstashKVAdapter`（REST）、`MemoryKVAdapter`。

- 服务层：`ShortLinkService`（短链）、`ConfigStorageService`（base config 存储，默认 30 天 TTL，支持含单行/多行注释的 YAML / JSONC / INI 模板）
- Node/Vercel 优先级：Redis > Upstash/Vercel KV > 内存兜底；`DISABLE_MEMORY_KV=true` 关闭兜底
- Cloudflare 支持 `SUBSINKER_KV` 或 `SUBLINK_KV` 与 `ASSETS` binding

## 协议解析、注释剥离、无损去重与配置构建

- **ProxyParser**（`src/parsers/ProxyParser.js`）按 URL scheme 分发到 `src/parsers/protocols/<protocol>Parser.js`。
- **注释词法剥离与混合分段解析**（`src/utils/commentProcessor.js` + `src/parsers/mixedInputParser.js`）：支持 `#`、`//`、`;` 单行/行尾注释与 `/* ... */` 多行块注释（1:1 保行号剥离，自动保护 URI `://`、节点 `#备注片段`、Base64 载荷内 `//`、SIP002 `;obfs=`、`exact:` 规则中的 `#` 与引号字符串），并支持同一输入流内混贴远程订阅、多协议 URI、Base64 订阅块、YAML 节点块、JSON/JSONC 出站对象与 Surge 节点行，记录 1-indexed `startLine` / `endLine`。
- **无损深层指纹去重与动态失效过滤**（`src/builders/helpers/proxyHelpers.js`）：`buildProxyFingerprint` 覆盖全协议路由细节（含 Reality `public-key`/`short-id`、VLESS `flow`、SSR `protocol-param`/`obfs-param`、Hysteria2 `obfs`/`ports`、`plugin-opts`、HTTP `headers`、WireGuard 隧道 IP/`reserved` 等），防止流量/到期占位节点吞噬真节点并保留跨地区 Anycast 标签；`filterProxiesByOptions` 支持短链持久化的 `filter_info_nodes`、`exclude` 及 `dedupe` 开关。
- **SSRF 防护与脱敏预览**：`httpSubscriptionFetcher.js` 与 `inlineClash.js` 拦截本机/内网地址、URL 内嵌凭据与超大响应；`src/services/nodePreviewService.js` 提供 `POST /api/preview` 逐源健康诊断（`ok` / `info_only` / `failed`）与 `/xray` URI 汇总。
- **前端交互工作台**（`src/components/Form.jsx` + `src/components/TextareaWithActions.jsx` + `src/components/formLogic.js`）内置全编辑区实时词法级语法高亮（含 `#` / `//` / `;` 单行与 `/* ... */` 多行注释高亮及 `⌘/`、`Shift+Alt+A` 快捷切换）、异常源一键移除、本机 Clash/Mihomo API 热加载与实测延迟测活、自动短链客户端唤起及纯离线 UTF-8 SVG 二维码生成器。

## 关键约定

- `.jsx` 文件用 Hono JSX runtime，**不是 React**；Alpine 含修饰符属性（如 `x-on:keydown.escape.window`）需使用对象展开语法 `{...{ 'x-on:...': '...' }}`
- `formLogic.js` 内联辅助函数须使用箭头函数（`const fn = () => {}`），禁止 `function fn()` 声明，避免 esbuild 注入 `__name()` 破坏浏览器端 `formLogicFn.toString()`
- 错误用 `ServiceError` 子类返回干净响应，绝不在错误信息、日志或 `/api/preview` 响应中回显上游订阅 Token、服务器 IP 与节点密码
