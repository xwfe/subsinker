# 私有订阅聚合部署

默认界面、更新提示及生成的策略组使用简体中文；`?lang=en-US` 仍可显式切换。

当前部署名称为 `sub`，入口为 `https://sub.<账户子域名>.workers.dev`。本地私有配置与模板须保持该名称，避免后续发布重新创建旧 Worker。
迁移仅更换 Worker 入口，保留原 `SUBLINK_KV` 绑定和管理员 Secret；KV 的历史名称不是废弃标志，不要据此删除。客户端已有订阅只需更换域名，保留 `/c/<随机代码>` 路径。
域名迁移不等于代码已经更新；当前运行版本及未完成事项以本地 `.roadmap/DEPLOYMENT-STATUS.md` 为准。

## 使用

多机场与既有 smart.js 配合时，先阅读 [模式选择与跨端设置](smart-subscription.md)。新增模式是显式选择，旧订阅不会自动迁移。

浏览器打开部署首页，用管理员账号登录。把机场订阅与单节点链接逐行粘贴，转换后点击“生成短链接”。Clash Party 和 FlClash 导入同一个 **Clash 短链接**，不要导入需要管理员登录的完整转换地址。

页面会自动记住生成的随机代码。以后修改来源后，重新转换并生成短链接即可，客户端地址不变，更新配置后生效。换浏览器时，把原链接末尾的随机代码填回“自定义短链接代码”。四种格式只写入一次，避免重复写入触发 KV 限流。订阅路径等同只读凭据，泄露后应换新路径并撤销旧 KV 记录；不要使用生日、手机号等可猜的路径。

## 部署

复制 `wrangler.private.example.toml` 为 `wrangler.private.toml`，填入自己账户新建的独立 KV ID。不要使用上游 `wrangler.toml` 中的示例 ID。

管理员密码放在被 Git 忽略的 `.dev.vars`，文件权限设为 `600`：

```dotenv
ADMIN_PASSWORD="使用密码管理器生成至少32位随机密码"
```

```bash
npx wrangler dev --config wrangler.private.toml --local --ip 127.0.0.1
npm test
npx wrangler deploy --config wrangler.private.toml --secrets-file .dev.vars
```

密码通过 Cloudflare Secret 随代码一并部署；不写入源码、公开配置或订阅地址。未配置密码时返回 503，不会退化为公开管理后台。只使用 HTTPS 公网入口。

上面的 `--secrets-file` 用于首次部署或主动更新密码。已有 `sub` 的日常代码发布保留云端 Secret，不重新上传密码：

```bash
npm test
npx wrangler deploy --config wrangler.private.toml --name sub --keep-vars
```

发布前记录实际目标的当前版本和 KV 绑定；发布后核对该目标的 100% 生效版本，并在同一域名验证模式选择和订阅转换。仅改名称、清理旧 Worker 或打包成功，都不代表新版已经上线。验收只使用虚构节点，并精确清理本轮测试键，不改现有订阅。

## 访问边界

`PRIVATE_MODE=true` 时：首页、转换、解析和写入接口要求管理员认证；写入只允许同源 JSON POST，旧 GET 写接口禁用。`/c/<随机代码>` 等四种只读订阅入口不需要管理员密码，直接返回配置，不跳转泄露长 URL。它们只读取已保存的输入，忽略请求附加的配置参数。

默认自动组是 `url-test`，不是 `fallback`。当前版本不提供完整的订阅账户台账；同路径更新是覆盖操作，修改前保留上一份输入。Cloudflare KV 更新传播不是跨地区瞬时同步，实际代理速度与客户端导入仍需在自己的网络验证。

停止服务时仅删除本次创建的 Worker；保留独立 KV 可恢复订阅。回滚先选择已验证的私有部署版本，不要回退到未受保护的上游版本。
