# DeepSeek Harness × JoyHouse

JoyHouse 桌面产品仓库，以锁定的 DeepSeek Harness（DSH）作为智能体运行时，并通过产品自有的 Host、Client 与 bundle 插件提供 JoyHouse UI 和服务。

本仓库不 fork DSH Web UI。上游源码是只读、精确锁定的兼容性输入；官方会话、工具、审批和工作区继续随 DSH 升级，JoyHouse 页面与品牌入口由标准 Client 插件组合进同一浏览器模块图。

## 当前状态

基础迁移阶段已经建立：

- `upstream/deepseek-harness/` 是固定到精确提交的只读 Git submodule；
- `upstream.json` 分别记录上游源码提交与实际运行时 artifact 版本；
- `@joyhouse/dsh-workbench` 可在外层 pnpm 工作区独立构建，不修改或链接上游 workspace；
- 同一个产品包声明 Host、Client 与 bundle 三个入口；
- CI 和本地门禁会拒绝漂移的 submodule、依赖版本、包名或 profile 组合；
- 现有 Tauri 应用及其完整 Git 历史已合并到 `apps/desktop/`；
- 根 pnpm workspace 和 lockfile 同时管理产品插件与桌面前端。

相邻的旧 `deepseek-harness-desktop` checkout 只保留为迁移来源，不再是新产品代码的事实源。相邻上游 checkout 中已有的 P0 实验改动仍未清理。

## 架构

```text
deepseek-harness-joyhouse/
├── apps/desktop/                         Tauri 生命周期与原生能力
├── packages/joyhouse-dsh-workbench/      JoyHouse DSH 产品插件
│   ├── src/index.ts                      Host face
│   ├── src/client/                       React Client face
│   └── cordis.patch.yml                  Bundle/profile 组合
├── integration/                          未安装 bundle 时的 P0 overlay
├── docs/tauri-integration.md              现有 Tauri 代码的下一阶段接入边界
├── upstream/deepseek-harness/            只读上游 submodule
├── upstream.json                         源码与运行时 pin
└── scripts/                              兼容门禁与升级工具
```

运行时目标：

```text
Tauri Desktop
└── 锁定版本的 DSH Runtime
    └── JoyHouse profile
        ├── @deepseek-ai/dsh-base
        ├── @deepseek-ai/dsh-web-app
        └── @joyhouse/dsh-workbench
            ├── Host：身份、entitlement、Market、受控原生操作（后续）
            └── Client：JoyHouse 导航、工作台与产品页面
```

浏览器端不保存支付凭证、长期授权或 Runtime token，也不直接执行 shell、写 profile 或安装插件。相应能力必须由 Host 插件或 Tauri 后端提供窄接口。

## UI 演进

P0 使用 `sidebar.footer.action` 向官方 sidebar 增加 JoyHouse 工作台入口，官方 layout、conversation、tool、approval、settings 与 workspace 保持启用。

后续需要更完整的 JoyHouse 视觉时，产品 Client 可以通过 profile 组合接管 `root/layout`，同时继续承载官方 sidebar、conversation 和 tool slot。只有产品外框和品牌由 JoyHouse 拥有，不复制上游 feature UI 或维护第二套会话状态。

Tauri 自身的 React 页面只负责安装、启动、更新、恢复和原生设置。DSH 就绪后的产品内容位于 DSH Client 插件中，避免长期维护一个与 Harness 状态分离的 iframe 产品前端。

## 开发

要求 Node.js `^22.19.0` 或 `>=24.0.0`，根工作区使用 pnpm 10.28.2。上游 submodule 保持自己的 pnpm 工作区，永远不加入本仓库 workspace。

```bash
git submodule update --init --recursive
corepack pnpm install --frozen-lockfile
corepack pnpm check
```

单独构建产品插件：

```bash
corepack pnpm build
corepack pnpm typecheck
```

构建会产生三个发行入口：`lib/index.js`、`lib/invariant.js` 和包装为 DSH 浏览器模块 factory 的 `lib/client.js`。

## 跟踪上游

Stable 桌面版本不在启动时无验证地跟随 `latest`。每次升级都在单独 PR 中同时审查：

1. 上游 submodule 的精确提交；
2. `upstream.json` 中的源码版本与运行时 package 版本；
3. JoyHouse 插件使用的 DSH peer/dev dependency family；
4. lockfile、Loader/profile smoke 和产品 UI 兼容性。

准备本地已有的目标提交后执行：

```bash
git -C upstream/deepseek-harness fetch origin
corepack pnpm upstream:pin -- --commit <40-character-sha> --runtime <dsh-version>
corepack pnpm install
corepack pnpm check
```

`source.version` 与 `runtime.version` 分开保存：发布制品不能仅凭版本号证明对应某个 Git 提交。升级通过 canary 后才能进入 stable，并保留上一组运行时和插件 artifact 用于回滚。

## Profile 接入

生产 profile 应把 `@joyhouse/dsh-workbench` 安装为可解析的 bundle dependency；包内 `dsh.bundle.patch` 会激活其 Host row，DSH Web loader 再从同一包的 `dsh.client` manifest 发现 `./client`。

在 bundle 安装闭环完成前，可以使用 `integration/cordis.patch.yml` 做直接 Loader overlay。无论使用哪条路径，缺少以下任一项都会导致 Client 不可见：构建后的 `./client` export、激活的 Loader row，以及 profile 依赖图中可解析的包。

`integration/profile.manifest.json` 描述产品托管的 `joyhouse` profile 目标。现有 Tauri 服务的精确改造位置、stable/local core 边界和发行 manifest 要求见 `docs/tauri-integration.md`。

## 分期

- P0：独立构建、sidebar 工作台、锁定上游与兼容门禁。
- P1：Host 产品桥，提供身份、运行摘要和已授权 Market 条目。
- P2：签名、entitlement、权限变更确认与受控安装闭环。
- P3：付款、订阅、撤销和结算；商业系统仍由 JoyHouse Cloud/Market 持有。
