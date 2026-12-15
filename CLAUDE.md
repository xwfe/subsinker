# CLAUDE.md

This file provides guidance to Claude Code when working with code in this repository.

## 协作偏好

- 用中文回复；代码注释用英文，注释写 why 不写 how。
- 简洁直接，不要多余总结和解释；除非存在高风险或信息缺口，直接写代码。
- 函数式优先，TS/JS 中避免 OOP；新功能优先复用或重构现有代码。
- 遵循 KISS、DRY 原则；从第一性原理解构问题，警惕 XY 问题；发现不合理方向立即指出，不奉承。

## 项目概览

Xuker 是多平台异构代理订阅聚合与转换引擎：支持将远程 HTTPS 订阅、各类协议 URI（VLESS / VMess / Hysteria2 / Hysteria v1 / Trojan / Shadowsocks / SSR / TUIC / AnyTLS / SOCKS5 / HTTP-Proxy / WireGuard）以及内联 Clash YAML / Sing-Box JSON / Surge / Base64 片段合并转换为客户端配置（Clash/Mihomo、Sing-Box、Surge、Xray），默认保留原始节点名称以便溯源。同一份代码运行在 Cloudflare Workers / Node.js / Vercel / Docker 上。技术栈：Hono（Web/JSX SSR）+ Vitest + Wrangler + esbuild + ioredis。

## 常用命令

- `npm run dev` — Wrangler 本地开发（Cloudflare Workers 入口）
- `npm run dev:node` — esbuild bundle + 启动 Node.js server（Docker 同此入口）
- `npm test` — Vitest（基于 `@cloudflare/vitest-pool-workers`，依赖 `wrangler.toml`）
- `npx vitest test/<file>.test.js` — 跑单个测试文件
- `npm run build` — Vercel 构建（输出到 `dist/vercel/`）

## 架构与关键模块

- 多运行时入口：`src/worker.jsx`（Cloudflare）、`src/platforms/node-server.js`（Node/Docker）、`api/index.js`（Vercel），统一调用 `src/app/createApp.jsx`。
- 混合异构解析：`src/parsers/ProxyParser.js` + `src/parsers/mixedInputParser.js` + `src/parsers/proxyToUri.js`。
- 配置构建与聚合：`src/builders/{Base,Clash,Singbox,Surge}ConfigBuilder.js` 及 `src/profiles/{inlineClash,smartClash}.js`（保持节点原始名称，仅在跨源重名冲突时加序号消歧）。
- 脱敏预览与鉴权：`src/services/nodePreviewService.js`（`POST /api/preview`）与 `src/app/privateAccess.js`（`PRIVATE_MODE=true` Basic 认证 + 同源 JSON POST 保护）。

## 关键约定

- `.jsx` 使用 Hono JSX runtime（非 React）；带点号的 Alpine 属性用 `{...{ 'x-on:click.outside': '...' }}` 展开。
- `src/components/formLogic.js` 内部辅助函数一律用 `const fn = () => {}`，防止 esbuild 注入 `__name` 导致浏览器运行时报错。
- 文档中的日期一律使用不带时区后缀的 `YYYY-MM-DD`。
