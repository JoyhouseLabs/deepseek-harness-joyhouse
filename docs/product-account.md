# Joyhouse product account

Workbench 0.4.4 / shared desktop core 0.1.2 introduce a desktop-only Joyhouse account launcher in the official `settings.launcher` slot. Native DeepSeek account settings remain responsible for model access.

- Login: select 登录 Joyhouse / Sign in to Joyhouse. The system browser opens app.joyhouse.chat. Sign in with WeChat, check the account and enter the eight-character desktop code. Native polling updates the menu with the display name.
- Account: open app `/account` to view and revoke authorized desktops. Each edition and dev/release installation stores its own credential. Log out revokes that credential and clears its credential and private continuity cache.
- Feedback: opens app `/feedback?product=life|work`. Users submit text and an optional screenshot there. No logs or conversation data are sent automatically.
- Model accounts, library device connections and enterprise grants remain independent; signing in never enables sync or grants data access.

Native credential files are private application data (Unix directory 0700/file 0600), not a keychain integration. Network failures preserve credentials for retry. The host only opens fixed HTTPS paths; tokens never enter URLs or iframe payloads. See cloud docs/product-account.md for expiry, browser consent and server-side protocol.

Browser/OS authorization has not been manually verified in this session; component, native and HTTP tests are separate evidence. Restart `pnpm desktop:dev` after updating the application; a web hot reload alone cannot register new native commands.

## 在个人桌面接续实践

在云端个人项目或实践页打开「继续上次那件事」，选定实践卡、需要带到设备的依据以及已连接的个人桌面，再确认授权。打开个人桌面的工作台，选择「在本机接续实践」。按 Alt+Shift+J 可以直接进入上次使用的有效授权。只有一项授权时，快捷键直接聚焦该实践的准备输入框。

「保存在本机」允许离线保存手写准备。原生宿主将依据、草稿及重试信息存入当前产品账号目录，文件权限为 0600。根据授权、设备和缓存期限，已查看的依据最多可离线使用 15 分钟。联网后重新校验授权，点击确认才会把准备保存到原实践。来源已变更时，自写草稿可在同一实践获得新授权后重新核对。网页撤销授权后，桌面联网刷新清除该授权的受管内容。取消整机授权或退出桌面账号会清除该设备的接续缓存。

网页也可以把一次本机笔记整理任务交给指定桌面。点击领取并手动选择一份 UTF-8 Markdown 或文本文件，最大 64 KiB。桌面显示原文与可编辑的首段候选，上限 300 个 UTF-16 单元。确认只发送候选，另在网页核对并存回原实践。每次任务使用零模型预算，后台不会遍历文件或自动上传。

### 复验

运行 `pnpm check`、`cargo test --manifest-path apps/desktop/src-tauri/Cargo.toml --lib` 和 `pnpm runtime:check`。正常桌面启动、安装和前端鉴权实测使用 `python3 scripts/personal-continuity-qa/startup.py`。官方 CLI 隔离安装和鉴权验收使用 `node scripts/qualify-product-runtime.mjs runtime apps/desktop/src-tauri/resources/joyhouse /tmp/joyhouse-harness-qualification.json`。

在有图形桌面的 macOS 上，先构建对应的个人云端 checkout，再运行 `node scripts/personal-continuity-qa/run.mjs /absolute/path/to/joyhouse-lifeos-cloud`。可通过 `PGBIN` 指定 PostgreSQL 16 工具目录。脚本在临时数据库签发两个合成设备身份，依次启动两个独立应用标识的 WKWebView。它使用原工作台的快捷键监听、桌面跨源消息桥、生产 React 面板与原生 Rust 命令，仅在测试副本中将原生 API 指向本机。断网、重新打开草稿、确认提交、文件候选、网页接受、设备撤权、重新授权下一台设备、变更依据后将自写草稿显式合并到新授权，均经过实际 HTTP / PostgreSQL。输入由测试派发键盘事件，并向浏览器文件控件放入合成文件。运行结束清理两个应用的测试目录和临时数据库。该测试覆盖同一台 Mac 上的两个桌面身份，耳机或其他实体外设需要单独实测。
