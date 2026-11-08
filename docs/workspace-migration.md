# 当前工作副本与验证记录

2026-11-08，用户确认以现有 JoyHouse 产品和最新规划为准，并要求在当前可写工作区新建目录继续开发和提交。

- 当前工作目录：`/Users/joyhouse/workspace/train-child/joyhouse-desktop`。
- 来源目录：`/Users/joyhouse/workspace/deepseek/deepseek-harness-joyhouse`，保持不变。
- 保留来源仓库历史，复制基点为 `130f91d6d6789a4bb9097e8fc2d75954cde4a684`；复制并逐一核对 333 个受版本管理或未提交的文件，保留已有删除。未复制被忽略的依赖、用户配置或缓存。
- 官方上游以独立对象副本保留，固定 `b150a551b8d465e31e418e1b2eaf5e79bbb7d28e`，没有引用原目录的 Git objects，也未改动其源码。
- `origin` 配置为拟用的 JoyhouseLabs 仓库地址，仅表示目标配置，不代表远端已创建或已推送。

本次保留现有工作台、套餐网关、知识库、本机能力桥接和插件安装流程的未提交实现；在新副本中修正产品版本清单为 `0.2.2`，清除内置资源里的模拟网关地址，并同步 catalog 依赖声明与锁文件。依赖包版本、完整 packages/snapshots 图与来源一致，未借迁移升级运行时或依赖。

## 已通过

- `node --test scripts/manifest.test.mjs`：4/4。
- `node scripts/verify-layout.mjs`：产品目录、版本与插件入口一致。
- `node scripts/verify-product-resources.mjs`：内置 tarball SHA-256、profile 和网关配置一致。
- `node scripts/verify-upstream.mjs`：官方源码 gitlink 与独立运行时锁定一致。
- `corepack pnpm install --frozen-lockfile --lockfile-only --offline`：锁文件符合当前所有 package 声明。
- `git diff --check`。

## 未通过／未执行的完整验证

`corepack pnpm install --frozen-lockfile --fetch-retries=0` 已通过锁文件一致性检查，但下载依赖时连接代理被 EPERM 拒绝；依赖未安装完成，不能宣称前端构建、类型检查或 Vitest 已通过。

`cargo test --manifest-path apps/desktop/src-tauri/Cargo.toml --offline --locked` 在解包依赖到系统 Cargo 缓存目录时被写权限拒绝，Rust 测试未运行完成。没有执行真实 Desktop、真实支付、真实模型或 Island 联网验收。

本次提交用于保存现有产品开发状态及迁移修正，不是发布验收。后续在本目录继续补齐上述检查与 [Island 集成](island-integration.md)，原目录不再作为当前窗口的写入目标。
