# CLAUDE.md

This file provides guidance to Claude Code when working with code in this repository.

## 协作偏好

- 用中文回复；代码注释用英文，注释写 why 不写 how。
- 简洁直接，不要多余总结和解释；除非存在高风险或信息缺口，直接写代码。
- 函数式优先，TS/JS 中避免 OOP；新功能优先复用或重构现有代码。
- 遵循 KISS、DRY 原则；从第一性原理解构问题，警惕 XY 问题；发现不合理方向立即指出，不奉承。
- 文档中的日期一律使用不带时区后缀的 `YYYY-MM-DD`。

## 项目概览

SubSinker 是多平台异构代理订阅聚合与转换引擎（界面、登录页、提示与输出策略组名全局默认简体中文 `zh-CN`）：支持将远程 HTTPS 订阅、各类协议 URI（VLESS / VMess / Hysteria2 / Hysteria v1 / Trojan / Shadowsocks / SSR / TUIC / AnyTLS / SOCKS5 / HTTP-Proxy / WireGuard）以及内联 Clash YAML / Sing-Box JSON / Surge / Base64 片段合并转换为客户端配置（Clash/Mihomo、Sing-Box、Surge、Xray），默认保留原始节点名称以便溯源。同一份代码运行在 Cloudflare Workers / Node.js / Vercel / Docker 上。技术栈：Hono（Web/JSX SSR）+ Alpine.js + Vitest + Wrangler + esbuild + ioredis。

## 常用命令

- `npm run dev` — Wrangler 本地开发（Cloudflare Workers 入口）
- `npm run dev:node` — esbuild bundle + 启动 Node.js server（Docker 同此入口）
- `npm test` — Vitest（基于 `@cloudflare/vitest-pool-workers`，依赖 `wrangler.toml`）
- `npx vitest test/<file>.test.js` — 跑单个测试文件
- `npm run build` — Vercel 构建（输出到 `dist/vercel/`）
- `npm run build:node` — Node/Docker 单文件构建（输出到 `dist/node-server.cjs`）
- `npm run deploy:private` — Cloudflare Workers 私有实例更新（`--config wrangler.private.toml --name sub --keep-vars`）

## 架构与关键模块

- 多运行时入口：`src/worker.jsx`（Cloudflare）、`src/platforms/node-server.js`（Node/Docker）、`api/index.js`（Vercel），统一调用 `src/app/createApp.jsx`。
- 注释词法剥离、异构解析与行号追踪：`src/utils/commentProcessor.js`（支持 `#` / `//` / `;` 单行与 `/* ... */` 多行块注释 1:1 保行号剥离）+ `src/parsers/ProxyParser.js` + `src/parsers/mixedInputParser.js`（记录 `startLine`/`endLine`）+ `src/parsers/proxyToUri.js` + `src/parsers/subscription/httpSubscriptionFetcher.js`（含 SSRF 与超时保护）。
- 无损指纹去重、动态过滤与构建：`src/builders/helpers/proxyHelpers.js`（全协议深层参数指纹、防止到期提示节点吞噬真节点、保护跨国 Anycast 标签、支持 `filter_info_nodes` / `exclude` / `dedupe`）、`src/builders/{Base,Clash,Singbox,Surge}ConfigBuilder.js` 及 `src/profiles/inlineClash.js`。
- 脱敏预览与多重防爆破鉴权：`src/services/nodePreviewService.js`（`POST /api/preview` 逐源健康诊断）与 `src/app/privateAccess.js` + `src/components/LoginPage.jsx`（自定义中文登录页、纯矢量 SVG 算术挑战 + WebCrypto PoW + 防重放 + 蜜罐 + IP 5 次失败锁定 15 分钟 + 30 天无状态 `HttpOnly` 签名会话，兼容 CLI Basic 认证）。
- 前端工作台：`src/components/Form.jsx` + `src/components/TextareaWithActions.jsx` + `src/components/formLogic.js`（全编辑区实时词法语法高亮与单行/多行注释快捷键 `⌘/`、`Shift+Alt+A`、异常源一键剔除、本地 Clash API 热加载与实测死节点清理/远程节点动态屏蔽、自动短链客户端唤起、纯离线 UTF-8 SVG 二维码生成）。

## 关键约定

- `.jsx` 使用 Hono JSX runtime（非 React）；带点号的 Alpine 属性用 `{...{ 'x-on:click.outside': '...' }}` 展开。
- `src/components/formLogic.js` 内部辅助函数一律用 `const fn = () => {}`，禁止 `function fn()` 声明，防止 esbuild 注入 `__name` 导致浏览器运行时报错。
- 绝不在错误信息、日志或 `/api/preview` 响应中回显上游订阅 Token、服务器主机名/IP 与节点密码。
