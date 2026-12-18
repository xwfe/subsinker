# Xuker

多协议异构代理订阅聚合与转换引擎（默认全中文界面与策略组）。支持将多个远程机场订阅、单节点分享链接与不同客户端的配置片段自由混贴，合并为一份干净的订阅地址，并**默认保留原始节点名称以便溯源**。

同一套代码可运行在 Cloudflare Workers、Node.js、Docker 与 Vercel 上，内置多重防爆破安全登录页、无损深层指纹去重、动态失效过滤、本地 Clash 直连测活、后台全链路存储去重与固定短链原址更新能力。

## 核心能力

- **即贴即转三区工作台布局（零重复入口）**：顶部极简导航栏专注语言、深浅色与退出登录（文档与 GitHub 统一归入页脚），工作台头部独立挂载全局「操作快照」入口；第一区配备默认 **18 行**（`402px`）主编辑区、模式分段开关、醒目危险红色「重置」（一键清空所有输入源与自定义配置并恢复出厂默认）以及「节点体检」「生成订阅」主按钮；第二区紧随输入卡片下方展示统一双标签输出坞（「订阅链接」与「节点体检」同屏切换，本地 Clash 客户端唤起与外部控制接口热加载/测活直接内嵌于 Clash 订阅卡片中，彻底消除重复弹窗与重复预览按钮）；第三区将过滤清洗与四标签分流定制明确归入「可选 · 默认已启用最优策略」区域。
- **全编辑区本地打包 CodeMirror 6 套件**：全站 4 处编辑区域（18 行主输入源工作台、动态屏蔽节点规则框、基础配置模板与自定义 JSONC 规则框）均由本地单文件打包的 CodeMirror 6 驱动（`/assets/xuker-editor.js`，零外部 CDN 脚本依赖，`immutable` + `ETag/304` 强缓存），内置异构多源词法高亮、行号栏、`/* ... */` 与 `{}`/`[]`/YAML 缩进块代码折叠、深浅色主题自动同步、多步 `⌘Z`/`⌘⇧Z` 撤销重做事务，以及节点体检面板点击 `L12` / `L5-L8` 行号徽章一键平滑定位并高亮对应源码行。原生支持 `#`、`//`、`;` 单行/行尾注释与 `/* ... */` 多行块注释（快捷键 `⌘/` 或 `Ctrl+/` 切换单行注释，`Shift+Alt+A` 或 `⌘⇧/` 切换多行块注释）。
- **后台全链路 KV 存储去重（零冗余空间占用）**：
  - **短链去重（`/shorten-v2`）**：对订阅查询参数做规范化排序与 SHA-256 反向索引（`xuker:shortlink:idx:*`），多次对相同订阅生成随机短链时直接复用已有安全短码（零新增 KV Key、零重复写入）；传入固定 `shortCode` 且内容未变时自动跳过冗余 `kv.put`，更新内容时自动清理旧索引；
  - **快照去重（`/api/snapshots`）**：按生成的有效订阅链接特征计算跨日期全局指纹，多次点击「生成订阅」若有效订阅链接未变，前端会话直接短路、后端零重复分配 `xuker:snapshots:item:*`；
  - **底包配置去重（`/config`）**：相同 JSON/YAML/INI 底包模板规范化后通过反向哈希复用同一 `configId`。
- **无损深层指纹去重与原始名称溯源**：完整比对全协议握手与路由参数（含 Reality `public-key`/`short-id`、SSR `protocol-param`/`obfs-param`、Hysteria2 `obfs`/`ports`、HTTP 自定义 `headers`、WireGuard 隧道 IP/`reserved` 等），自动防止「流量/到期提示假节点」吞噬真节点并保留跨地区 Anycast 标签；也可随时关闭去重开关保留 100% 原始条目。
- **动态与交互式双层失效清理**：
  - **短链拉取动态清理**：客户端每次刷新固定短链时自动跳过失联/超时的单个坏订阅源，并按短链保存的开关**实时剥离套餐到期/流量提示假节点**（`filter_info_nodes=true`）及**屏蔽名单内的失效节点**（`exclude`）；
  - **工作台实测精准剔除**：「节点体检」面板支持一键剔除失联或已到期的输入源；通过 Clash 订阅卡片内嵌的「本地内核」或体检面板直连本地 Clash / Mihomo 控制接口（`127.0.0.1:9090` / `:9097`）并发实测真实握手延迟后，支持一键删除手工死节点并将远程订阅内部的死节点自动加入动态屏蔽名单。
- **自动短链唤起与纯离线多模式二维码**：点击客户端导入或二维码时自动生成（或复用）固定短链防长 URL 截断；内置零外部请求的纯离线矢量二维码生成器，支持「App 内扫订阅直链」与「系统相机扫码唤起 `clash://` / `flclash://` / `mihomo://`」双模式切换及 SVG 下载。
- **按日期倒序的操作快照与 Gzip 压缩同步**：仅在点击「生成订阅」产出最终订阅链接（及发布固定短链）时，自动将输入源与全部配置经 Web Streams `gzip` 压缩后同步至后端 KV（跨日期同有效订阅自动去重，保留最近 50 条）；单纯的「节点体检」仅压缩记录在本机 `localStorage`（最多 30 条）不占用后端存储。支持一键完整还原并在顶部以琥珀色横幅醒目标注「当前为快照还原」状态。
- **多重防爆破私有工作台**：开启 `PRIVATE_MODE=true` 后提供专属中文 Web 登录页（本机 30 天免输密码 `HttpOnly` 签名会话，零浏览器原生弹窗、零 KV 额度消耗），内置纯矢量图形算术验证码、浏览器 WebCrypto SHA-256 算力证明（PoW）、单次防重放、蜜罐防爬与 IP 5 次失败自动锁定冷却（可选叠加 Cloudflare Turnstile）；客户端只读短链 `/c/:code` 免密直出且不暴露上游订阅 URL。

## 支持矩阵

| 维度 | 支持范围 |
| --- | --- |
| **输入协议 URI** | `vless`、`vmess`、`hy2` / `hysteria2`、`hysteria` (v1)、`trojan`、`ss`、`ssr`、`tuic`、`anytls`、`socks5` / `socks`、`http-proxy` / `https-proxy`、`wireguard` / `wg` |
| **输入配置与订阅** | `https://` 远程订阅、Base64 订阅块、Clash / Mihomo YAML、Sing-Box JSON / JSONC、Surge INI / 单行节点（含 `snell`） |
| **CodeMirror 6 编辑器** | 默认 18 行主工作台、行号栏、`/* */` 与 `{}`/`[]`/YAML 代码折叠、`#` `//` `;` `/* */` 注释快捷键（`⌘/`、`Shift+Alt+A`）、多步 `⌘Z` 撤销重做、体检行号一键跳转、1:1 保行号剥离 |
| **输出客户端格式** | Clash / Mihomo (`YAML`)、Sing-Box (`JSON`，自动适配 1.11 / 1.12+ / 1.14+)、Surge (`CONF`)、Xray / V2Ray (`Base64 URI`) |
| **客户端一键唤起** | Clash Party / Clash Verge (`clash://`)、Mihomo Party (`mihomo://`)、FlClash (`flclash://`)、Sing-Box (`sing-box://`)、Surge (`surge:///`) |

## 两种聚合模式选型

| 模式 | 适用场景 | 输出特点 |
| --- | --- | --- |
| **标准多端** (`standard`) | 需要同时导出 Clash / Sing-Box / Surge / Xray 订阅，或使用内置分流规则集 | 四端通用；支持内联展开远程订阅及动态过滤到期/屏蔽节点 |
| **纯净节点池** (`inline`) | 客户端本地已维护独立覆写脚本（如 `smart.js`），仅需服务端聚合干净节点池 | 全量展开并无损去重远程订阅与异构手工节点，剥离上游 DNS / TUN / 端口与冗余后台测速组 |

## 快速开始

### 1. 本地开发与预览

```bash
npm install

# Cloudflare Workers 本地运行时预览 (默认 127.0.0.1:8787)
npm run dev -- --local --ip 127.0.0.1 --port 8787

# 或使用 Node.js 运行时启动
npm run dev:node
```

### 2. Cloudflare Workers 私有部署与自定义域名绑定（推荐）

1. 创建专属 KV 命名空间并记录返回的 `id`：
   ```bash
   npx wrangler kv namespace create XUKER_KV
   ```
2. 复制私有配置模板并填入 KV `id`（如需绑定 Cloudflare 托管域名，可在 `routes` 中开启 `custom_domain = true`，发布时 Wrangler 会自动签发证书并创建 DNS 路由记录）：
   ```bash
   cp wrangler.private.example.toml wrangler.private.toml
   ```
   ```toml
   routes = [
     { pattern = "xdw.cc.cd", custom_domain = true }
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
   后续仅更新代码或路由配置时执行：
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
| `/clash`、`/singbox`、`/surge`、`/xray` | `GET` | 按 `config`（及可选 `filter_info_nodes`、`exclude`、`dedupe`）实时生成对应客户端订阅 |
| `/clash/validate` | `POST` | 校验纯净节点池（`inline`）输入并返回有效节点数与过滤/去重统计 |
| `/api/preview` | `POST` | 节点体检接口：解析混合输入并返回脱敏节点总数、逐源健康诊断（含行号定位）、协议/地区统计与兼容提示 |
| `/api/snapshots`、`/api/snapshots/:id` | `GET` / `POST` / `DELETE` | 读取、压缩同步与删除后端订阅操作快照（相同有效订阅链接跨日期自动去重，零冗余写入） |
| `/shorten-v2` | `POST` | 生成、复用或按 `shortCode` 原址更新固定短链（相同订阅自动复用已有短码） |
| `/c/:code`、`/b/:code`、`/s/:code`、`/x/:code` | `GET` | 客户端只读固定短链（分别对应 Clash、Sing-Box、Surge、Xray） |
| `/resolve` | `GET` | 反解析同源短链，供网页端自动回填历史配置与过滤规则 |
| `/assets/xuker-editor.js` | `GET` | 本地打包的 CodeMirror 6 编辑器脚本（带 `ETag` 与 `immutable` 强缓存） |
| `/auth/challenge`、`/auth/login`、`/auth/logout` | `GET` / `POST` | 私有模式下签发矢量验证码 + PoW 挑战、校验登录并管理 `HttpOnly` 签名会话 |

## 进阶文档

- [私有订阅聚合部署与安全防护指南](docs/private-deployment.md)
- [多源聚合、无损去重与失效订阅/节点动态清理指南](docs/smart-subscription.md)

## 致谢

本项目在早期演进中参考并致谢开源项目 [7Sageer/sublink-worker](https://github.com/7Sageer/sublink-worker)。

## 许可证

基于 [MIT License](LICENSE) 开源。仅供网络技术学习与个人合规配置管理使用。
