# 路由与当前服务责任

依据：2026-11-12 实际 `/etc/nginx/conf.d/{app,cloud,auth,island}.joyhouse.chat.conf` 与现有源代码。这里的 owner 是服务责任边界，不是个人账户。

| 域名/路径 | 当前上游 | 客户端与契约 | 迁移要求 |
| --- | --- | --- | --- |
| app `/api/v1/wechat/` | `127.0.0.1:8100` | 微信扫码网关；内部端点待进一步盘点 | 保留精确路径优先级 |
| app `/oauth/` | `127.0.0.1:18812` | Capture OAuth，PKCE/device/scopes | 保留既有客户端与 callback |
| app `/api/cloud/` | `127.0.0.1:18812` | Bearer + scope + device 约束，密文 Capture/旧同步 | 不转换为普通网页 Cookie 写入 |
| app `/login` | 通常 3010；有 `scan_token` 时转 `/oauth/wechat/complete` | 微信 assertion 回调和旧网页登录共存 | 不能统一 SPA fallback 吞掉条件分支 |
| app `/api/auth/joyhouse/start`、`/api/`、`/` | `127.0.0.1:3010` | 旧 Web、设备 API、页面资源 | 分模块切换，兼容旧写入者 |
| cloud 全站 `/` | `127.0.0.1:4410` | 资料网页 + `/v1` 设备同步 | 只可单独调整首页；保留 callback 和 API |
| auth `/api/v1/wechat/` | `127.0.0.1:8100` | 微信网关 | 独立依赖 |
| auth 其余 `/` | `127.0.0.1:8000` | 中央身份颁发者 | 不能把旧 `joyhouse-cloud` 服务当作中央 auth 替换 |
| island `/api/` | `127.0.0.1:3001` | Island 身份与居民/任务 | 本次不切换 |
| island `/assets/`、`/` | 静态资源/SPA | 场景网页 | 本次不切换 |

四站 HTTP 的 ACME 校验路径需保留，其余 HTTP 跳 HTTPS；auth 还包含微信验证静态文件。迁移不能整份覆盖已有 TLS/Nginx 配置。

进程/服务与数据依赖已补查，见 [去敏依赖记录](evidence/dependencies.json)：

| 端口 | systemd 服务 / 工作目录 | 实际数据依赖 |
| --- | --- | --- |
| 8000 | joyhouselabs-backend / `/deploy/joyhouselabs/backend` | PostgreSQL `joyhouse`；Redis DB 0 |
| 8100 | smart-study-api / `/opt/smart-study/apps/api` | PostgreSQL `smartstudy`；Redis DB 3 |
| 18810 | joyhouse-cloud / `/opt/joyhouse-cloud/releases/oauth-20260815T000140Z` | PostgreSQL `joyhouse`，与中央 auth 共库 |
| 18812 | joyhouse-cloud-capture / `/opt/joyhouse-cloud/staging/releases/2efe568d60b6` | PostgreSQL `joyhouse_cloud_capture` |

两项 Redis DB 属于已有共享服务；迁移不能 FLUSHDB、整体更换凭据或误撤销其他产品授权。完整内部端点/登录事务恢复仍需独立验收。

## 旧 app API

| 方法 | 路径族 | 认证/责任 |
| --- | --- | --- |
| GET | `/api/health` | 公开健康，不能作为真实 release 来源 |
| GET | `/api/lifeos/session` | 查询 Web 会话状态 |
| GET | `/api/auth/joyhouse/{start,callback}` | OAuth state、PKCE、中央身份；不是普通 API 重定向 |
| POST | `/api/lifeos/device/{start,exchange}` | 配对协议入口与频率控制 |
| GET | `/api/lifeos/device/status` | 设备 Bearer |
| POST | `/api/lifeos/device/{revoke,preferences,fitness,content}` | 设备 Bearer；同步与 AI scope 分开 |
| POST | `/api/lifeos/ai/v1/chat/completions` | 设备与独立 AI 授权/配额 |
| GET | `/api/lifeos/{pairing,devices,events}` | Web 会话；events 为 SSE |
| POST | `/api/lifeos/{pairing/approve,devices/revoke,logout,command,library-upload}` | Web 会话 + Origin/CSRF；旧 Core 为 writer |

## 资料服务 API

- GET `/healthz`、`/`、静态 `/web/{app.mjs,preview.mjs,styles.css}`、`/web/api/auth-options`。
- GET `/web/oauth/start`、`/auth/callback`：独立 OAuth state/PKCE；现有 client `happyhouse-cloud-web`。
- POST `/web/api/login`：高级设备凭据登录，不等于绑定账号所有权。
- GET `/web/api/{session,devices,manifest,entries,note,image,history}`：当前库范围内的 Web 会话。
- POST `/web/api/{logout,bind,create-library,select-library,device-connection,revoke-device,restore}`：Cookie + Origin/CSRF；账号操作与设备文件登录权限有区别。
- `/v1/vaults/:vault/{manifest,version,history}` 为 GET、`commit` 为 POST：设备 Bearer，CAS revision、历史、tombstone；Cookie 不得替代设备授权。

## Capture API 与待核实边界

源代码 `joyhouse-cloud/src/joyhouse_cloud/cloud_router.py` 的 `/api/cloud/v1` 包含 profile、device-session、devices、sync push/pull/ack、captures/changes/ack/delete、capture-keys/targets/put、backup manifest、installations/events/receipts。保留每个端点原有 scope；桌面 ack/delete/keys.manage 与扩展 write/own.read/keys.read 不可合并。

`oauth_router.py` 包含 authorize、wechat/complete、local/complete、token、revoke、service-token 及 JWKS。**源代码存在不代表同域名全部已暴露**：例如 JWKS 和 Market `/api/account/v1` 不在当前 app `/oauth/`、`/api/cloud/` 分流范围。M0 后续需核实实际入口，不能据代码新增公网暴露或启用开发登录。
