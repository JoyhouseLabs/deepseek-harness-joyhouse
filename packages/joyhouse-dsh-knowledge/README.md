# @joyhouse/dsh-knowledge

独立资料中心插件，拥有自己的 Harness Host、Client、bundle、语言资源和版本。不依赖 Joyhouse 工作台或桌面壳；通过官方侧栏和 keyed main 插槽打开，默认保留左侧菜单，也可进入专注模式。

## 编辑与资料管理

- 工具栏提供一级／二级／三级标题、加粗、斜体、删除线、项目列表、编号、待办、引用、代码块、表格、分隔线、链接和图片。选中文字后点按钮即可；加粗／斜体支持 Ctrl+B／I（Mac：⌘B／I）。
- 这是工具栏辅助的 Markdown 编辑器，编辑区仍显示语法；「预览」展示排版，尚不是所见即所得富文本编辑器。文件继续使用可迁移的 `.md` 格式。
- 支持笔记搜索、标签、双链、反向链接、子笔记与大纲。
- 「今日工作日志」按本地日期创建或重开日志，保留已写内容。
- 图片支持 PNG、JPEG、GIF、WebP，每张最多 10 MB，存入 `attachments/`，不上传图片服务。编辑区可 Ctrl+V／⌘V 粘贴截图；工具栏添加图片插入光标位置，侧栏添加图片追加到笔记末尾。
- 自动保存、顺序写入与内容冲突检查；保存失败保留草稿。切换模块与专注模式保持当前窗口内的编辑状态。退出进程前仍需确认「已保存」。

## 设置关系和标签

- **子笔记**：在右侧点「新建子笔记」，或打开已有笔记，在「设置父笔记」中选择归属。父子关系写入 `parent` 属性，可解除；普通引用不再自动推断为子笔记。旧的链接仍保留在链接／反向链接中。
- **链接**：右侧「插入笔记链接」选择目标，编辑模式插入光标处，预览模式追加到末尾。底层是 `[[notes/目标.md]]`。
- **反向链接**：自动显示哪些笔记引用当前笔记。删除引用需要编辑来源笔记中的链接，无须单独维护反向链接。
- **标签**：右侧「编辑标签」用逗号输入多个名称，支持复用已有标签。改名或删去名称只影响当前笔记，并同步清理正文对应的 `#标签`（不修改代码块）。左侧自动汇总、计数和筛选全库标签，最后一处引用移除后该标签自然消失；当前没有全库批量重命名。
- **删除／重命名**：收在笔记顶部「更多」菜单，删除仍需确认。笔记属性在预览中隐藏，仍可在 Markdown 编辑区查看。

## 原版 Harness 安装

当前对应 **Harness 0.2.2-rc.1，Node 24.9+**。按该版本官方 Host RPC 和 Web UI 插槽实现；不修改官方源码。其他版本需重新验证，不能假定自动兼容。

在本仓库根目录生成插件包：

```sh
pnpm desktop:prepare
```

已安装该版本原版 `dsh` 后，退出正在运行的 Harness，在本仓库根目录执行：

```sh
dsh plugin --profile web add "$PWD/apps/desktop/src-tauri/resources/joyhouse/joyhouse-dsh-knowledge-0.4.4.tgz"
dsh web
```

插件包目前是本地 tarball，未发布到 npm。已用官方 CLI 在隔离的 `DSH_HOME` 完成离线安装及 profile 配置组合检查；构建时已包含 Markdown、消毒与 YAML 库，不重复下载这些依赖。安装时 pnpm 可能提示 profile 未安装 peer，官方 Harness 运行时通过自己的模块解析提供这些 peer；不要另装不同版本的 React 或 Harness 核心。官方插件管理器安装 bundle 后会加入该 profile；使用 CLI 打印的带认证链接打开页面。若使用原版桌面壳，应选择其实际 profile 和同一个 `DSH_HOME`，不要把 Joyhouse 托管的 profile 当作原版配置。

第一次进入资料中心点击创建资料库。默认位置：

```text
$DSH_HOME/joyhouse/library/vault
```

如需使用已有资料，启动 Harness 前设置环境变量 `JOYHOUSE_KNOWLEDGE_ROOT` 为资料目录的绝对路径。不会扫描或迁移其他旧库；已有非空目录不会写入示例内容。浏览器不能通过 RPC 指定任意目录。默认 Host 仅允许本机 loopback 和已认证 owner，禁止远程 authority 和 agent 调用该文件接口。

Host 的笔记上限为 2 MiB，图片 10 MiB，目录最多 10,000 项，文本索引累计最多 32 MiB；拒绝目录穿越、隐藏路径与库内符号链接。删除文件移入本库 `.trash`，不会立即销毁内容。重命名不自动重写已有双链。

## Joyhouse Desktop 增强

在 Joyhouse Desktop 中，插件继续使用原来的 Rust vault 桥、用户选择的资料目录与云同步凭据，不静默改到新的 Host 默认目录。原生文件夹选择、云同步和原生截图回退由桌面壳提供；原版 Harness 的这一版只有本地资料功能，不展示不可用的云同步或文件夹选择按钮。

云同步须显式连接，默认只在本地。资料不会自动发送到 Island 或模型。微信登录、设备授权与同步部署见 [同步服务说明](../../services/library-sync/README.md)。冲突与历史恢复生成副本；服务器可读取同步内容，当前不是端到端加密。

## 开发与验证

在仓库根目录执行：

```sh
pnpm --filter @joyhouse/dsh-knowledge build
pnpm --filter @joyhouse/dsh-knowledge typecheck
node --test scripts/library*.test.mjs scripts/clipboard.test.mjs
pnpm check
```

测试包括 Host 文件读写、路径限制、owner 权限、图片、保存冲突、编辑命令，以及打包 Client 在 React/DOM 中的独立加载、工具栏操作、自动保存和模块切换。它们不等同于真实桌面视觉验收、原版应用端到端验收或生产发布。
