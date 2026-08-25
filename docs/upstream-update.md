# 上游升级作业手册

本手册用于把一个经过评审的 DeepSeek Harness 版本推进到 JoyHouse canary。Stable 运行时不能在应用启动时自动追随 `latest`。

## 1. 升级输入

升级前需要两组独立证据：

- 源码证据：`deepseek-ai/deepseek-harness` 的完整 40 位 commit；
- 发行证据：官方 `deepseek-harness-pkg` Release 的精确版本、tag、tag commit 和四个平台 SHA-256。

源码版本与运行时版本可能相同，但不能据此推断二者来自同一 commit。`upstream.json` 因此分别记录两者。

## 2. 准备运行时 Release JSON

从官方 Release 页面/API 核对 tag commit 与每个资产的 digest，并在工作区外准备一份 JSON：

```json
{
  "package": "@deepseek-ai/dsh",
  "version": "0.1.2",
  "release": {
    "repository": "https://github.com/dsh-tauri-desk/deepseek-harness-pkg",
    "tag": "dsh-0.1.2-<run-id>",
    "commit": "<40-character-release-tag-commit>",
    "assets": {
      "deepseek-harness-pkg-linux.zip": "sha256:<64-lowercase-hex>",
      "deepseek-harness-pkg-macos-arm64.zip": "sha256:<64-lowercase-hex>",
      "deepseek-harness-pkg-macos-x64.zip": "sha256:<64-lowercase-hex>",
      "deepseek-harness-pkg-windows.zip": "sha256:<64-lowercase-hex>"
    }
  }
}
```

脚本拒绝额外/缺失的顶层字段、错误仓库、版本与 tag 不匹配、短 commit、缺少平台资产和非规范 digest。

## 3. 移动整组 pin

先确保主仓库和上游 submodule 中没有无关改动，再执行：

```bash
git -C upstream/deepseek-harness fetch origin
corepack pnpm upstream:pin -- \
  --commit <40-character-source-sha> \
  --runtime-release /absolute/path/to/reviewed-runtime-release.json
corepack pnpm install
```

`upstream:pin` 会一起移动 submodule gitlink、`upstream.json`、DSH peerDependencies 与 pnpm catalog。它不会下载运行时资产，也不会相信版本号推导出的 URL。

## 4. 评审差异

至少检查：

- `git diff --submodule=log` 中只有预期上游范围；
- 上游 changelog、Client slot contracts、profile/bundle loader 和 CLI 参数是否变化；
- `upstream.json` 的 runtime Release 元数据与官方发布完全一致；
- lockfile 中所有 `@deepseek-ai/dsh-*` 仍只有一个批准版本族；
- 生成的 JoyHouse tarball 摘要和 `product-manifest.json` 随代码变化合理更新；
- 没有把上游 workspace 路径、源码文件或 `latest` 查询引入产品构建。

## 5. 本地门禁

```bash
corepack pnpm check
cargo check --manifest-path apps/desktop/src-tauri/Cargo.toml
cargo test --manifest-path apps/desktop/src-tauri/Cargo.toml
```

随后至少做三条 smoke：

1. 空数据目录创建并启动 `joyhouse` profile；
2. `web` profile 仍能作为官方兼容路径启动；
3. 人为制造 runtime/plugin 版本不一致时，进程在 spawn 前失败并进入恢复状态。

## 6. Canary 与 Stable

升级先进入 canary，记录完整 tuple：桌面版本、source commit、runtime Release、JoyHouse 插件版本/摘要和 profile schema。只有同一 tuple 通过自动化与人工 smoke 后才能提升到 stable。

回滚必须回滚整个兼容 tuple，而不是只降级 submodule 或 npm 版本。当前源码级回滚通过 revert 升级提交完成；发行级原子 rollback receipt 和签名 channel manifest 仍属于下一阶段工作。
