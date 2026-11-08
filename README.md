# JoyHouse Desktop × DeepSeek Harness

JoyHouse 的桌面产品仓库。它把 DeepSeek Harness（DSH）作为经过验证、精确锁定的智能体引擎，同时由 JoyHouse 自己拥有桌面品牌、工作台 UI、产品 profile 和发布节奏。

本仓库是最新 Island 集成的唯一产品主线，见 [集成计划](docs/island-integration.md)。当前开发副本的迁移、验证结果和未完成检查见 [工作副本记录](docs/workspace-migration.md)；开发提交不等于已发布安装包。

核心原则是“组合，不 fork”：官方会话、工具、审批、设置与工作区继续随 DSH 演进；JoyHouse UI 通过标准 Client slot 进入同一个 React 应用，不复制上游 Web UI，也不维护第二份会话状态。

## 已实现

- 上游源码以只读 submodule 锁定到精确 commit；
- 运行时锁定到官方 Release 的 tag、commit 及四个平台 SHA-256，不查询未验证的 `latest`；
- `@joyhouse/dsh-workbench` 同时提供 Host、Client 与 bundle 三个产品入口；
- 桌面端内嵌可复现的产品 tarball 和 `product-manifest.json`，启动前校验摘要；
- 首次启动创建托管 `joyhouse` profile，并按顺序组合官方 base、Web UI 与 JoyHouse 工作台；
- 托管 profile 强制使用应用管理的固定 DSH core，缺失或漂移时自动修复，修复失败则在 spawn 前停止；
- 首启默认进入 JoyHouse 套餐激活，不再要求用户先填写 DeepSeek 官方 API Key；
- 默认模型路由为 `joyhouse/deepseek-chat`，由 JoyHouse 网关校验套餐、计量并转发请求；
- 支付、权益轮询和网关凭证写入均留在 Tauri 宿主，iframe 只接收不含密钥的公开状态；
- 原 `web` profile 保留为官方兼容路径，用户自建 profile 不被重写；
- 桌面窗口、图标、About 与工作台已切换为 JoyHouse 品牌；
- 桌面自更新不再指向导入历史中的旧仓库：未显式配置 JoyHouse 发布仓库时安全关闭。

## 架构

```text
JoyHouse Desktop (Tauri)
├── 原生生命周期、安装、校验与恢复
├── JoyHouse 控制面（创建支付、确认权益）
├── DSH 凭证写入（网页不可读）
└── 固定版本 DSH Runtime
    └── managed profile: joyhouse
        ├── @deepseek-ai/dsh-base
        ├── @deepseek-ai/dsh-web-app
        └── @joyhouse/dsh-workbench
            ├── Host face     产品组合与生命周期
            ├── Client face   付费首启、JoyHouse 导航和工作台 UI
            └── bundle face   profile 组合入口

JoyHouse Model Gateway
└── 校验桌面 token 与套餐 → 注入服务端 DeepSeek 凭证 → 转发 OpenAI 兼容请求
```

目录边界：

```text
apps/desktop/                         Tauri 2 桌面应用
packages/joyhouse-dsh-workbench/      JoyHouse DSH 产品插件
integration/                          托管 profile 的声明输入
upstream/deepseek-harness/            只读上游 submodule
upstream.json                         已批准的源码/运行时兼容元组
scripts/                              构建、制品和漂移门禁
docs/upstream-update.md               上游升级作业手册
docs/tauri-integration.md             桌面托管契约与完成度
docs/gateway.md                       付费控制面与模型网关协议
```

浏览器端不持有支付凭证、长期授权或 Runtime token，也不能直接执行 shell、写 profile 或安装插件。这类能力只能通过 Host 插件或 Tauri 后端暴露的窄接口进入。

## 开发

要求 Node.js `^22.19.0` 或 `>=24.0.0`，使用仓库声明的 pnpm 10.28.2。

```bash
git submodule update --init --recursive
corepack pnpm install --frozen-lockfile
corepack pnpm check
cargo test --manifest-path apps/desktop/src-tauri/Cargo.toml
```

不接真实付费服务的本地端到端测试需要两个终端：

```bash
# 终端 1：模拟支付控制面和模型网关
corepack pnpm gateway:mock

# 终端 2：启动桌面
JOYHOUSE_CONTROL_PLANE_URL=http://127.0.0.1:4400 \
JOYHOUSE_GATEWAY_BASE_URL=http://127.0.0.1:4400/v1 \
  corepack pnpm desktop:dev
```

桌面打开支付页后点击“完成模拟支付”，首启页会自动激活。未提供两个 URL
时应用显示“产品网关尚未配置”，不会把模型请求误发到其他线路。生产构建和
服务端协议见 [JoyHouse 网关接入](docs/gateway.md)。

根构建会先构建工作台、生成确定性的 `.tgz`、写入并验证产品 manifest，再构建桌面前端。上游 workspace 永远不加入外层 pnpm workspace。

## 跟踪上游

一次升级必须把以下内容作为同一个 PR 和同一个可回滚提交审查：

1. DSH 源码 commit；
2. DSH runtime 精确版本；
3. 官方 runtime Release tag 与 tag commit；
4. Linux、macOS arm64、macOS x64、Windows 制品摘要；
5. JoyHouse peer graph、lockfile、内嵌产品资源和兼容测试。

升级命令不再接受单独的 `--runtime <version>`，而是要求一份已人工核对的完整 runtime Release JSON：

```bash
git -C upstream/deepseek-harness fetch origin
corepack pnpm upstream:pin -- \
  --commit <40-character-source-sha> \
  --runtime-release /absolute/path/to/reviewed-runtime-release.json
corepack pnpm install
corepack pnpm check
cargo test --manifest-path apps/desktop/src-tauri/Cargo.toml
```

完整流程、JSON 格式、评审清单与回滚规则见 [上游升级作业手册](docs/upstream-update.md)。

## Profile、网关与 UI 边界

JoyHouse 通过官方 `settings.onboarding` 接管首启激活，并通过
`sidebar.footer.action` 增加自有工作台。Agent 工作区仍使用官方
conversation/tool/approval/workspace surfaces；Research 与 Growth 入口明确标记为规划中。

`joyhouse` provider 是托管 profile 的默认线路。官方 DeepSeek provider 仍保留，
只有用户主动选择“改用自己的 API Key”并完成官方配置后才作为显式后备线路。

未来若要拥有更完整的产品外框，可以通过 profile 组合接管 `root/layout`，但仍应承载官方 feature slots，而不是复制它们。Tauri 自己的 React 页面只负责安装、启动、恢复、更新和原生设置；运行后的产品内容继续放在 DSH Client 插件里。

## 发布边界

桌面自更新仓库在 Rust 编译期通过 `JOYHOUSE_RELEASE_REPO` 指定：

```bash
JOYHOUSE_RELEASE_REPO=https://github.com/<owner>/<joyhouse-repo> \
  corepack pnpm --filter @joyhouse/desktop tauri build
```

该值必须是 `https://github.com/owner/repo`。未配置时检查更新返回 `UPDATE_DISABLED`，不会退回旧桌面仓库或任意默认地址。

当前仍保留导入桌面的 Tauri identifier `io.github.hairyf.deepseek-harness-desktop`，目的是让已迁移用户继续读取原 AppData。发布新的独立安装轨道前，应设计一次显式的数据目录迁移，再在单独版本中更换 identifier。

根仓库只保留生效的 CI；从旧桌面导入、位于 `apps/desktop/.github` 的历史工作流已移除。签名、公证与目标 JoyHouse Release 仓库确定后，再从根目录建立新的发布工作流。

## 下一阶段

- 部署 JoyHouse 控制面与网关，并把生产 URL 固化进签名构建；
- 接入真实支付回调、订阅续费、撤销、用量计量和结算；
- 完成身份、已授权 Market 清单和权限变更确认闭环；
- 建立签名 channel manifest、整组 tuple receipt 与失败更新的原子回滚。
