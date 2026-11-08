# cloud.joyhouse.chat 生产部署

部署日期：2026-11-08。用户授权使用当前正式域名并通过 root SSH 更新服务器。

- 主机：`116.62.105.150`；域名现有 A 记录指向该主机，无需改 DNS。
- 当前生产代码：`e53686c`，`/opt/joyhouse-library-sync/releases/e53686c`，`current` 指向该版本。初始同步服务版本为 `acd6985`。
- 服务：`joyhouse-library-sync.service`，专用账号 `joyhouse-sync`，开机启动，失败重启。
- 运行时：独立复制 Node `v24.21.0` 到 `/opt/joyhouse-library-sync/runtime/node`。
- 数据：`/var/lib/joyhouse-library-sync/library.sqlite`，目录 `0700`、数据库 `0600`；不存放在版本目录内。
- 监听：仅 `127.0.0.1:4410`。Nginx 配置 `/etc/nginx/conf.d/cloud.joyhouse.chat.conf`。
- HTTPS：启用服务器已有 `cloud.joyhouse.chat` 证书，当前有效期至 2026-12-19；沿用现有 Let's Encrypt renewal 配置。
- 回滚快照：`/opt/joyhouse-library-sync/backups/20261108T125243Z`。首次安装前该域名无活动 vhost，旧证书没有被使用。

旧 `joyhouse-cloud`、`joyhouse-cloud-capture` 服务仍被 app / auth 依赖，未替换其代码或数据库。这里只将 `cloud.joyhouse.chat` 入口接到最新资料同步服务，避免破坏仍在使用的账号和 Capture 功能。

## 已通过

- 公网 TLS 证书与域名验证；HTTP 301 跳转到 HTTPS。
- `/healthz` 返回 `200`；无凭据同步请求返回 `401`。
- 两份不同设备凭据访问同一独立测试库，笔记、图片字节一致。
- 不同账号凭据不能读取测试库。
- 过期基线写入返回 `409`；相同内容重试不重复产生版本。
- 历史版本、游标分页、删除墓碑、旧版本恢复副本。
- 重启服务后再次执行上述 HTTPS 场景，通过。
- 测试完成后撤销三个测试凭据，实际请求均返回 `401`。
- 新建个人云库仍为空，未上传用户真实资料。
- `app.joyhouse.chat` 和服务器源站 `island.joyhouse.chat` 仍返回 `200`，原有五个相关服务均 active。

测试只使用合成笔记与图片字节。真实双桌面 UI / 系统文件选择器未验收。原生同步引擎的本地双目录测试通过，但新加的真实 HTTPS Rust 测试在本地沙箱因网络限制未通过，不能将服务端 HTTPS 验收冒充桌面端验收。

## 运维

```sh
systemctl status joyhouse-library-sync
journalctl -u joyhouse-library-sync --since '10 minutes ago'
curl --fail https://cloud.joyhouse.chat/healthz
```

后续版本上传到新的 release 目录，运行该版本 `services/library-sync/deploy/activate.sh`。脚本会保存旧 vhost、unit、release 指向和一致性数据库快照；启动或 HTTPS 检查失败时回滚配置和进程。数据库快照不会自动恢复覆盖现有数据。

设备连接文件只保存在受限目录中，不入库、不写入日志或部署记录。个人桌面需要在“资料中心 → 云同步”中主动导入连接文件后，才会上传当前资料库。同步不授予模型或岛上 Agent 资料权限。

## 网页资料中心发布（2026-11-08）

生产版本 `e53686c` 已启用网页首页，替代原来的 JSON 服务说明。发布包同时包含 `services/library-sync` 与 `packages/joyhouse-library-web`。更新前已保存一致性数据库备份，回滚快照位于 `/opt/joyhouse-library-sync/backups/20261108T155323Z`，可回到 `acd6985`。

使用隔离的 `smoke-web-e53686c` 云库通过真实 HTTPS 验证：

- 首页与三个静态资源 200，HTML 的 CSP、no-store、frame-ancestors 限制生效。
- 设备连接文件换取 Secure / HttpOnly / SameSite=Strict 会话；未登录读取资料或图片返回 401。
- 按内容搜索、Markdown 正文、图片字节、版本历史与恢复副本读取正常。
- 无 CSRF 或错误 Origin 的恢复请求返回 403；网页 Cookie 不能充当原生同步 Bearer 凭据。
- 恢复产生新路径，当前笔记版本不变。
- 服务重启后原网页会话继续有效；已删除资料可列出，退出后同一 Cookie 返回 401。
- 测试内容已写入删除墓碑，测试会话临时文件已删除，测试设备凭据已撤销；撤销后在线网页会话立即返回 401。
- 原有 app / island 页面继续 200，五个相关服务保持 active。

本地自动测试 30 项通过，生产服务器上同步／网页的 7 项针对性测试通过。由于浏览器自动化宿主不可用，以上为 HTTP 与数据层验收，不代表已完成真实浏览器视觉、键盘或系统文件选择器验收。
