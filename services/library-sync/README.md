# Joyhouse Life OS 资料同步

> 2026-11-12：生产实现已统一到独立 `joyhouse-lifeos-cloud` 的 PostgreSQL 服务，规范入口为 `https://app.joyhouse.chat/library`。本目录保留旧 SQLite 实现和协议测试参考，不再作为生产部署源。cloud 网页跳转 app，v1 代理同一新服务，旧凭据需显式换新；本机文件不删除。请先读 [当前接入说明](../../../joyhouse-lifeos-cloud/docs/unified-library.md)。下文为历史部署文档。

独立的 Node + SQLite 服务，默认仅监听 `127.0.0.1:4410`。桌面默认本地保存；只有用户为当前资料库导入连接文件后，才上传 Markdown 和图片。标签与链接保存在 Markdown 中，在各端重新建立索引，不同步缓存、模型凭据、隐藏文件、Agent 配置或工具权限。

已于 2026-11-08 部署到 `https://cloud.joyhouse.chat`，当前生产服务版本 `51d2dc9`（2026-11-09 更新）。入口提供网页资料中心和同步 API，可浏览、搜索、预览图片与恢复历史副本。服务器与验证记录见 [部署记录](deploy/PRODUCTION.md)。已实现微信账号统一登录与旧库绑定；手机／网页编辑和端到端加密属于后续工作。

## 本地启动

使用 Node 22.19+（推荐项目使用的 Node 24），无需安装额外依赖。以下命令从仓库根目录运行；连接文件和数据库放在仓库外。

```sh
export JOYHOUSE_SYNC_DB="$HOME/.joyhouse-library-cloud/library.sqlite"
export JOYHOUSE_SYNC_PUBLIC_URL="http://127.0.0.1:4410"

# 同一 account + vault，多设备分别签发，便于分别撤销。
node services/library-sync/cli.mjs provision my-account personal laptop "$HOME/laptop.joyhouse-connection.json"
node services/library-sync/cli.mjs provision my-account personal desktop "$HOME/desktop.joyhouse-connection.json"
node services/library-sync/cli.mjs serve
```

在新版 Joyhouse Life OS 的「资料中心 → 云同步」导入对应连接文件。导入前提示会上传当前资料库；连接文件包含服务器地址、账号、云库和设备密钥，是敏感文件，请勿提交到 Git。另一台真实设备必须使用共同可达的 HTTPS 地址，不能用 `127.0.0.1`。

第一次连接会合并两端现有资料；同名不同内容保留冲突副本。开启后桌面运行期间每 30 秒重试；编辑区获得焦点时暂缓自动同步，可以点击「立即同步」。桌面关闭后不会运行。网络失败不会回滚本地保存；再次同步扫描相对基线的改动，因此无需内存任务队列。单次同步最长 120 秒，逐文件保存进度，下轮继续。

同步执行期间暂时锁定资料中心操作，以免远端文件替换与编辑器保存交错。已有脏草稿先保存，结束后重读当前笔记；恢复历史保存为 `.restored-<摘要>` 副本，不覆盖当前内容。`.conflict-<摘要>` 冲突副本会在下轮同步到其他设备。原路径删除会进入本地 `.trash`，云端保留删除记录和旧版本。

## 正式部署

1. 将 `services/library-sync/` 放在服务器 `/opt/joyhouse-library-sync/`，以专用非 root 用户运行 Node。
2. 设置数据库到持久目录，例如 `/var/lib/joyhouse-library-sync/library.sqlite`。默认每库历史内容总额度 1 GiB，可设置 `JOYHOUSE_SYNC_QUOTA_BYTES`。每库最多 10,000 个路径，单篇 Markdown 2 MiB、单张图片 10 MiB；历史默认不清理，达到额度后拒绝新内容，需管理员扩容。
3. 采用 systemd 示例保持运行，前面配置 HTTPS 反向代理。仅代理 HTTPS 服务，4410 不直接暴露公网。JSON 请求体允许 14 MiB，代理超时至少 150 秒。应用禁止跨源浏览器数据访问；原生同步使用 Bearer，网页使用独立 Cookie 会话。
4. 使用实际 HTTPS 域名设置 `JOYHOUSE_SYNC_PUBLIC_URL` 后签发连接文件；更改域名后必须重新签发。公开地址只用于生成连接文件，不会自动建立 DNS 或证书。
5. 先创建独立 `smoke-...` 测试库、签发设备凭据并运行下述探针，再连接真实资料库。不得把已有笔记上传用于测试。

```ini
# /etc/systemd/system/joyhouse-library-sync.service
[Unit]
Description=Joyhouse library sync
After=network.target

[Service]
User=joyhouse-sync
Group=joyhouse-sync
WorkingDirectory=/opt/joyhouse-library-sync
Environment=JOYHOUSE_SYNC_DB=/var/lib/joyhouse-library-sync/library.sqlite
ExecStart=/usr/bin/node /opt/joyhouse-library-sync/cli.mjs serve
Restart=on-failure
UMask=0077
NoNewPrivileges=true
ProtectSystem=strict
ProtectHome=true
PrivateTmp=true
ReadWritePaths=/var/lib/joyhouse-library-sync

[Install]
WantedBy=multi-user.target
```

反向代理示例（把 `sync.example.com` 替换为实际域名）：

```caddyfile
sync.example.com {
    request_body { max_size 14MB }
    reverse_proxy 127.0.0.1:4410
}
```

服务端只保存 token 的 SHA-256 摘要，按设备撤销；每个 token 只能访问一个账号下的一个云库。旧库账号标签由管理员签发时指定；微信资料库归属单独保存，不能凭相同标签认领。网页主要使用微信登录，也保留设备连接文件登录。云同步与模型调用、岛上 Agent 授权无关。传输使用 HTTPS；服务端 SQLite 是明文资料，请保护服务器磁盘和备份。这不是端到端加密方案。

```sh
# 撤销设备（使其后续请求返回 401）
node services/library-sync/cli.mjs revoke "$HOME/laptop.joyhouse-connection.json"

# 一致性备份，可在服务运行期间执行；输出文件必须尚不存在。
node services/library-sync/cli.mjs backup /secure-backups/library-2026-11-08.sqlite
```

恢复备份必须先停止服务，并在安全位置保留原数据库及 WAL/SHM 文件，再恢复完整快照。较新的客户端检测到服务端历史回退会停止同步，需管理员确认数据后在客户端断开重连，不能自动把缺失云端历史当作删除。

## 协议 v1

请求头 `Authorization: Bearer <设备 token>`，所有响应 `Cache-Control: no-store`，不提供重定向或公开附件链接。

| 请求 | 含义 |
| --- | --- |
| `GET /healthz` | 非敏感健康状态 |
| `GET /v1/vaults/:id/manifest` | 当前各路径 `{path,rev,hash}`，包含 hash=null 的删除记录 |
| `POST /v1/vaults/:id/commit` | `{path,baseRev,dataBase64}`；baseRev=0 表示新文件，dataBase64=null 表示删除 |
| `GET /v1/vaults/:id/version?path=...&rev=...` | 指定版本内容和 SHA-256 |
| `GET /v1/vaults/:id/history?path=...&before=...` | 最新 100 个版本；path 可空，before 为分页游标 |

写入在 SQLite 事务里比较当前 revision，冲突返回 409；已接受的相同内容重试不产生新版本。401 是凭据失效，413 是大小／额度限制，429 是速率限制。文件名使用保守的跨平台规则，不接受隐藏路径、软链接、路径穿越、大小写冲突或目录／文件路径重叠。历史保留上传成功的版本，不代表每次键盘输入都有云端备份。

## 验证

```sh
node --test scripts/library-sync.test.mjs
cargo test --manifest-path apps/desktop/src-tauri/Cargo.toml --offline service::vault::sync

# 仅允许以 smoke- 开头的独立测试库，写入并删除一个探针文件。
node scripts/smoke-library-sync.mjs /secure/smoke.joyhouse-connection.json
```

自动测试覆盖完整 HTTP 路由处理器（进程内）、SQLite 持久化、账号隔离、撤销、版本分页、上传 CAS、删除、额度，以及 Rust 同步引擎的双文件夹编辑、离线、冲突和恢复。2026-11-08 已在生产独立测试库完成真实 HTTPS 双设备凭据验证，并在重启服务后复测。系统文件选择器和两台真实桌面的完整验收尚未完成；本地沙箱内直接执行 Rust HTTPS 验收会被网络限制阻止。

部署后可用 `scripts/verify-library-sync-live.mjs` 配合三个仅限 `smoke-` 库的连接文件验证双设备、租户隔离、冲突、重试、历史和恢复。测试后撤销凭据；不得用个人资料库替代测试库。

原生客户端真实网络验收（需要允许网络的本地开发环境）：

```sh
JOYHOUSE_SYNC_TEST_CONNECTION=/secure/smoke.joyhouse-connection.json cargo test --manifest-path apps/desktop/src-tauri/Cargo.toml --offline deployed_https_roundtrip -- --ignored
```

## 网页资料中心

打开 `https://cloud.joyhouse.chat`，点击微信扫码登录。首次登录后，使用原来的 `*.joyhouse-connection.json` 文件绑定已有云端资料库，或者明确选择新建空白资料库。没有上传的本地笔记不会显示在网页中。设备连接文件登录保留为高级入口。

- 分类：全部资料、工作日志、笔记、图片、已删除；搜索文件名和 Markdown 全文，每页 50 条。
- 阅读：基础 Markdown、工作日志任务列表、库内双链和图片；原始 HTML 只显示为文字，外部图片不会自动请求。
- 历史：按文件分页回看，历史版本可以恢复成新副本。恢复副本在桌面下次同步时下载，当前文件不被覆盖。
- 身份：微信会话绑定统一账号和当前选择的资料库，有效期 12 小时；设备文件登录绑定原设备，撤销该设备立即使这种会话失效。微信账号归属不会因某台设备撤销而删除。服务端只保存会话摘要，使用 Secure/HttpOnly/SameSite=Strict Cookie，不把设备令牌放在 URL 或浏览器存储中。
- 网页会话不被 `/v1/.../commit` 接受。内容写操作仅限“从已有历史版本恢复到新副本”；账号管理支持绑定／新建／选择资料库、生成和撤销设备连接。全部修改请求校验 Origin 与 CSRF，选库后的内容访问还校验请求的资料库，防止旧标签页误操作。

UI 源码在 `packages/joyhouse-library-web/src`，由同步服务同源提供静态文件，不依赖 CDN、第三方脚本或前端构建工具。发布包必须同时包含该目录。网页会话表 `web_sessions` 在服务启动时幂等创建，兼容已有设备凭据和同步数据；回滚旧服务不需要删除此表。

验证：`node --test scripts/library-web.test.mjs scripts/library-sync.test.mjs`。生产探针 `scripts/verify-library-web-live.mjs CONNECTION STATE prepare` 与 `resume` 分两次执行，中间重启服务，校验网页登录、权限、搜索、图片字节、历史恢复、会话持久性与退出。仅允许 `smoke-` 测试库；STATE 含测试 Cookie，必须放在受限目录，完成后自动删除。

## 微信授权与首次绑定（2026-11-09）

配置 `JOYHOUSE_LIBRARY_AUTH_ORIGIN=https://auth.joyhouse.chat` 和 `JOYHOUSE_LIBRARY_OAUTH_CLIENT_ID=happyhouse-cloud-web`。生产认证服务已登记此客户端及 `https://cloud.joyhouse.chat/auth/callback`；保留历史客户端 ID，不需要改认证服务或共享密钥。未配置时仅显示设备文件登录。

- `/web/oauth/start` 建立 10 分钟单次事务，使用 S256 PKCE。回调校验绑定发起浏览器的 state 与 HttpOnly/Lax Cookie，再从服务器向认证服务换取账号。回调 code 不进入页面脚本，认证服务 access token 不保存、不返给浏览器。
- 身份键为可信 issuer + account.user_id，要求 active 状态。昵称仅展示；首次登录不自动建库、不自动认领旧库。
- 绑定需要当前微信会话、CSRF、原库有效设备令牌，以及网页明确确认。库只属于一个微信账号；不同账号即使持有旧令牌也不能重新绑定。旧令牌仍保留原来的设备同步权限，可单独撤销。
- 「资料库与设备」选择已拥有的库；最多新建 20 个库。为当前库下载新的桌面连接文件后，在桌面「资料中心 → 云同步」导入。每库最多 100 个活跃设备；网页可撤销，文件丢失时重新生成。当前流程通过文件交接，不声称原生桌面已经实现 OAuth 自动回填。
- 身份、归属、账号会话与 OAuth 事务采用新增表迁移；旧 vault.account、笔记、历史和设备不改写。微信恢复历史的审计记录使用无外发 token 的专用网页 actor。撤销桌面设备不会撤销账号会话；退出会立即删除当前账号会话，统一账号状态在下一次 OAuth 登录时重新校验。
- 授权服务独立，Island 的模型、Agent 和 NFT 权限不授予资料访问。资料访问仍受本服务显式归属和设备授权约束。

验证：`node --test scripts/library-identity.test.mjs scripts/library-web.test.mjs scripts/library-sync.test.mjs`。覆盖 PKCE、浏览器绑定、过期／重放／停用账号、旧库安全绑定、同名账号隔离、设备权限、跨标签页选库与历史恢复。生产仅验证真实 OAuth 跳转和失败回调；实际微信扫码与真实旧库绑定必须由用户本人完成，测试不得伪造生产身份或替用户绑定。
