# 私有订阅聚合部署与安全防护指南

默认界面、自定义登录页、错误提示及生成的策略组名称全部默认使用简体中文；传入 `?lang=en-US` 可显式切换英文界面。

## 日常使用流程

多机场与本地 `smart.js` 配合时，建议先阅读 [多源聚合、无损去重与失效订阅/节点动态清理指南](smart-subscription.md)。

1. 浏览器打开部署域名（如 `https://xdw.cc.cd`），在专属 Web 登录页输入管理员密码并完成算术安全验证登录（默认勾选本机 30 天免输密码，采用无状态 `HttpOnly` 签名 Cookie，不弹浏览器原生 Basic Auth 弹窗；右上角可随时一键退出）。
2. 在「输入源」默认 **18 行**（`402px`）CodeMirror 6 编辑区中逐行或混合粘贴机场 `https://` 订阅、各协议单节点链接或 YAML / JSON / Surge 节点片段。
3. 下方「过滤与分流定制（可选）」默认开启**「动态过滤到期/流量提示占位节点」**与**「无损合并同参数重复节点」**；也可展开**「排除失效节点规则」**填入关键词、正则或 `exact:节点名`。若需彻底清空所有输入源与自定义配置回到初始状态，点击主操作栏红色**「重置」**按钮即可。
4. 点击**「节点体检」**可查看逐源健康诊断与脱敏节点清单；点击**「本机 Clash 测活」**可通过本机 `127.0.0.1:9090` / `:9097` 并发实测真实握手延迟——随后点**「剔除实测死节点」**即可自动按行删除手工死节点，并将远程订阅内部的死节点自动写入动态屏蔽名单。
5. 点击**「生成订阅」**后，在紧随其下的「订阅链接」面板中可直接点击 Clash 卡片上的**导入 Clash / Mihomo / FlClash**、展开**本地内核**一键直推热加载，或点击**二维码**扫码导入。多次对相同内容生成订阅或短链时，后台自动识别并复用已有记录与短码，绝不重复占用 KV 空间；后续增删节点沿用同一短码重新发布即可原址更新。

## 首次部署、自定义域名与日常更新

1. 复制 `wrangler.private.example.toml` 为 `wrangler.private.toml`，将 `kv_namespaces` 中的 `id` 替换为你自己账户下的 Cloudflare KV ID，并在 `routes` 中绑定 Cloudflare 托管的自定义域名（例如 `xdw.cc.cd`）：

```toml
routes = [
  { pattern = "xdw.cc.cd", custom_domain = true }
]
```

> 说明：`custom_domain = true` 会在执行 `wrangler deploy` 时自动在你的 Cloudflare 域名下创建 Worker Custom Domain 路由与边缘 TLS 证书，无需手工添加 CNAME 记录；前提是该主域名（如 `cc.cd` 或对应 Zone）已托管在当前登录的 Cloudflare 账号下。

2. 在本地新建 `.dev.vars`（已在 `.gitignore` 中忽略，建议权限设为 `600`）：

```dotenv
ADMIN_PASSWORD="使用密码管理器生成的高强度密码"
```

3. 本地调试、测试与首次带密钥发布：

```bash
npx wrangler dev --config wrangler.private.toml --local --ip 127.0.0.1
npm test
npx wrangler deploy --config wrangler.private.toml --name sub --secrets-file .dev.vars
```

4. 日常代码或域名路由更新（保留线上已有 Secret，无需重复上传密码）：

```bash
npm test
npm run deploy:private
```

发布后可运行 `node scripts/smoke-profiles.mjs https://xdw.cc.cd` 使用纯虚构节点完成鉴权、完整节点池及防覆盖保护验收。若线上未配置 `ADMIN_PASSWORD`，服务会安全关闭并返回 `503`。

## 多重防攻击与安全边界

开启 `PRIVATE_MODE=true` 后，后台默认启用多层级防爆破与防滥用保护（零 KV 写入开销）：

- **纯矢量图形挑战 + WebCrypto 工作量证明（PoW）**：`GET /auth/challenge` 动态生成无 `<text>` 标签的随机旋转抖动矢量曲线算术验证码（防 DOM/正则爬虫提取），绑定客户端 IP 与 5 分钟有效期进行 HMAC-SHA256 签名，并要求浏览器完成 SHA-256 前导零算力证明（正常浏览器数十毫秒无感完成，存在失败记录的 IP 自动提升难度）。
- **一次性防重放 + 蜜罐 + IP 自动锁定冷却**：每张验证码令牌提交一次即刻销毁防重放；内置隐藏蜜罐字段拦截自动填表脚本；同一客户端 IP（`CF-Connecting-IP`）在 10 分钟内连续验证或 Basic 认证失败 **5 次**，自动临时锁定 **15 分钟**（返回 HTTP `429` 与 `Retry-After`）。
- **可选接入 Cloudflare Turnstile**：若在环境变量/Secret 中额外配置 `TURNSTILE_SITE_KEY` 与 `TURNSTILE_SECRET_KEY`，登录页会自动叠加渲染并强制校验 Cloudflare Turnstile 官方人机令牌。
- **跨站写入拦截、请求体限流与 SSRF 防护**：所有 `POST` 写接口强制校验同源 `Origin` / `Sec-Fetch-Site` 与 `application/json`，限制请求体体积上限（登录接口 `8 KiB`，配置/预览接口 `2 MiB`）；远程订阅抓取统一拦截本机回环、私有局域网段、链路本地地址与 URL 内嵌账号密码。
- **客户端只读短链**：`/c/:code`、`/b/:code`、`/s/:code`、`/x/:code`（强制 24–128 位随机字符）供客户端免登录只读拉取，服务端内部直出配置并返回 `Cache-Control: no-store`，不通过 `302` 暴露上游订阅 URL，且忽略外部附加的查询参数覆盖。

## 忘记或轮换管理员密码

- **查看本机已保存的部署密码**：在仓库根目录执行 `cat .dev.vars` 即可查看 `ADMIN_PASSWORD`。
- **重置线上 Cloudflare Workers 管理员密码**：
  ```bash
  npx wrangler secret put ADMIN_PASSWORD --config wrangler.private.toml --name sub
  ```
  输入新密码回车后立即生效，所有旧的浏览器 `HttpOnly` 登录会话自动吊销失效（无需手动清理 KV）。
