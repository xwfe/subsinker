# AGENTS.md

## 协作偏好

- 用中文回复；代码注释用英文，注释写 why 不写 how。
- 简洁直接，不要多余总结和解释；除非存在高风险或信息缺口，直接写代码。
- 函数式优先，TS/JS 中避免 OOP；新功能优先复用或重构现有代码。
- 遵循 KISS、DRY 原则；从第一性原理解构问题，警惕 XY 问题。
- 发现不合理的需求或方向要立即指出，不奉承。

## 项目概览

Xuker 是多平台异构代理订阅聚合与转换引擎：支持将远程 HTTPS 订阅、各类协议 URI（VLESS / VMess / Hysteria2 / Hysteria v1 / Trojan / Shadowsocks / SSR / TUIC / AnyTLS / SOCKS5 / HTTP-Proxy / WireGuard）以及内联 Clash YAML / Sing-Box JSON / Surge / Base64 片段合并转换为客户端配置（Clash/Mihomo、Sing-Box、Surge、Xray），默认保留原始节点名称以便溯源。同一份代码可运行在 Cloudflare Workers / Node.js / Vercel / Docker 上。技术栈：Hono（Web/JSX SSR）+ Vitest + Wrangler + esbuild + ioredis。

## 常用命令

- `npm run dev` — Wrangler 本地开发（Cloudflare Workers 入口）
- `npm run dev:node` — esbuild bundle + 启动 Node.js server
- `npm test` — Vitest（基于 `@cloudflare/vitest-pool-workers`，依赖 `wrangler.toml`）
- `npx vitest test/<file>.test.js` — 跑单个测试文件
- `npm run build` — Vercel 构建（输出到 `dist/vercel/`）
- `npm run deploy` — `setup-kv` + `wrangler deploy`

无 ESLint/Prettier/Biome 配置，未启用自动格式化。

## 多运行时架构

入口分平台：`src/worker.jsx`（Cloudflare）、`src/platforms/node-server.js`（Node/Docker）、`api/index.js`（Vercel）。三者都通过 `createApp(runtime)`（`src/app/createApp.jsx`）创建同一个 Hono app。

- `src/runtime/{cloudflare,node,vercel}.js` 提供平台适配
- `src/runtime/runtimeConfig.js` 规范化 KV、资源获取、日志、环境变量默认值

## KV 存储抽象

统一接口：`get(key)`、`put(key, value, options)`、`delete(key)`。实现：`CloudflareKVAdapter`、`RedisKVAdapter`（ioredis）、`UpstashKVAdapter`（REST）、`MemoryKVAdapter`。

- 服务层：`ShortLinkService`（短链）、`ConfigStorageService`（base config 存储，默认 30 天 TTL）
- Node/Vercel 优先级：Redis > Upstash/Vercel KV > 内存兜底；`DISABLE_MEMORY_KV=true` 关闭兜底
- Cloudflare 支持 `XUKER_KV` 或 `SUBLINK_KV` 与 `ASSETS` binding

## 协议解析与配置构建

- **ProxyParser**（`src/parsers/ProxyParser.js`）按 URL scheme 分发到 `src/parsers/protocols/<protocol>Parser.js`。
- **混合分段解析**（`src/parsers/mixedInputParser.js`）支持同一输入流内混贴远程订阅、多协议 URI、Base64 订阅块、YAML 节点块、JSON 出站对象与 Surge 节点行。
- **节点溯源命名**：合并时默认保持节点原有名称不变，仅在同名冲突时追加数字序号消歧。
- **脱敏预览服务**（`src/services/nodePreviewService.js`）提供 `POST /api/preview` 节点统计诊断与 `/xray` 多格式统一 URI 序列化（`src/parsers/proxyToUri.js`）。
- **Builder 模式**：`SingboxConfigBuilder` / `ClashConfigBuilder` / `SurgeConfigBuilder` 继承 `BaseConfigBuilder`；`src/profiles/{inlineClash,smartClash}.js` 提供纯净完整节点池与公共 Smart 分流配置构建。

## 关键约定

- `.jsx` 文件用 Hono JSX runtime，**不是 React**；Alpine 含修饰符属性（如 `x-on:keydown.escape.window`）需使用对象展开语法 `{...{ 'x-on:...': '...' }}`
- `formLogic.js` 内联辅助函数须使用箭头函数，避免 esbuild 注入 `__name()` 破坏浏览器端 `formLogicFn.toString()`
- 错误用 `ServiceError` 子类返回干净响应，绝不在错误信息或预览响应中回显上游订阅 Token 与节点密码
