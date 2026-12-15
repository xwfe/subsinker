# 私有订阅聚合部署指南

默认界面、提示信息及生成的策略组名称统一使用简体中文；传入 `?lang=en-US` 可显式切换英文界面。

## 日常使用流程

多机场与本地 `smart.js` 配合时，建议先阅读 [多机场聚合与 Smart 分流模式指南](smart-subscription.md)。

1. 浏览器打开部署域名，使用管理员账号密码登录。
2. 在「输入源」中逐行或混合粘贴机场 `https://` 订阅、各协议单节点链接或 YAML / JSON / Surge 节点片段（可先点「预览节点」核对合并后的节点数与协议分布）。
3. 点击「转换」，随后在结果区点击「生成短链接」。
4. 客户端（如 Clash Party、FlClash、Sing-Box、Surge）导入对应的**固定短链**（如 `/c/<随机代码>`），不要直接导入需要管理员登录的长参数链接。

浏览器会自动记住当前短链代码。后续增删订阅源或手工节点时，保持同一短链代码重新转换并发布即可原址更新，客户端刷新订阅后立即生效。跨设备管理时，可将原短链末尾的代码填入「自定义短链接代码」框复用（也可直接把已有短链粘贴进输入框自动还原配置）。

## 首次部署与日常更新

1. 复制 `wrangler.private.example.toml` 为 `wrangler.private.toml`，将 `kv_namespaces` 中的 `id` 替换为你自己账户下的 Cloudflare KV ID。
2. 在本地新建 `.dev.vars`（已在 `.gitignore` 中忽略，建议权限设为 `600`）：

```dotenv
ADMIN_PASSWORD="使用密码管理器生成至少32位随机密码"
```

3. 本地调试、测试与首次带密钥发布：

```bash
npx wrangler dev --config wrangler.private.toml --local --ip 127.0.0.1
npm test
npx wrangler deploy --config wrangler.private.toml --secrets-file .dev.vars
```

4. 日常代码更新（保留线上已有 Secret，无需重复上传密码）：

```bash
npm test
npx wrangler deploy --config wrangler.private.toml --keep-vars
```

管理员密码通过 Cloudflare Secret 存储，不写入代码库或订阅 URL。若线上未配置 `ADMIN_PASSWORD`，服务会安全关闭并返回 `503`，不会退化为无保护的公开后台。

## 访问控制与安全边界

开启 `PRIVATE_MODE=true` 后：

- **管理接口受控**：首页 `/`、实时转换（`/clash`、`/singbox`、`/surge`、`/xray`）、节点预览（`/api/preview`）、短链解析（`/resolve`）与写入接口（`/shorten-v2`、`/config`）均要求管理员 Basic 认证。
- **跨站写入防护**：写入操作仅接受同源 `application/json` 的 `POST` 请求，禁用 `GET` 写入，防止跨站请求伪造覆盖订阅。
- **客户端只读短链**：`/c/:code`、`/b/:code`、`/s/:code`、`/x/:code`（24–128 位随机代码）供客户端免密只读拉取，服务端内部直接渲染配置并返回 `Cache-Control: no-store`，不通过 `302` 跳转暴露上游长参数链接，且忽略客户端附加的查询参数覆盖。
- **短链即凭据**：随机短链路径等同于该订阅的只读访问令牌，请勿公开分享或使用可猜测的短词；一旦怀疑泄露，更换新随机代码重新生成并在 KV 中删除旧键即可。
