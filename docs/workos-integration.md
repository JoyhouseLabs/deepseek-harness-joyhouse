# 个人 / 企业桌面分离

2026-11-12 最新决定：个人桌面在本仓库，企业桌面在 `../joyhouse-workos-desktop`。
业务插件与 API 在 `../joyhouse-workos`，joyhousebot 仍是执行服务。

本仓库是共用桌面核心源码的唯一维护处。`desktop.product.json` 提供产品配置；
`node scripts/export-desktop-core.mjs <目标 vendor 目录>` 导出版本化源码包与摘要。
正式发布归档前提交并验证源码，更新核心版本后让企业桌面显式升级。不要让启动自动跟随本仓库 HEAD。
本地候选归档可记录 `sourceDirty: true`，其基线 commit 与逐文件摘要必须保留，不能宣称该 commit 已包含候选改动。
公共源码包覆盖原生生命周期、安装/更新、React 外壳、共享导航、官方 Runtime 元数据；
不包含个人笔记、凭据、编译缓存、node_modules 或个人业务插件。

企业仓库校验归档 SHA-256 和逐文件摘要，生成忽略的 `.build`；只覆盖声明式产品/品牌/清单配置。
维护公共源代码在这里，企业产品配置在企业仓库，不维护第二份可编辑的 Tauri/React 外壳。
初版归档本地保存，尚未发布公共核心包或企业安装包。

个人默认 profile 移除了企业 bundle。现有托管 profile 会停用该入口但保留草稿数据库与已安装包；
不自动复制数据或凭据到企业版。其他自定义 profile 不在迁移范围内。

| 设置 | Life OS | Work OS |
| --- | --- | --- |
| 应用 ID | io.github.hairyf.deepseek-harness-desktop | chat.joyhouse.workos.desktop |
| Harness 正式数据 | ~/.dsh | ~/.joyhouse-workos |
| Harness 开发数据 | ~/.dsh.dev | ~/.joyhouse-workos.dev |
| Harness 正式 / 开发端口 | 3080 / 3081 | 3180 / 3181 |
| Vite / HMR | 1420 / 1421 | 1520 / 1521 |
| 数据覆盖变量 | DSH_HOME | JOYHOUSE_WORKOS_DSH_HOME |

企业 CLI shim 只写自己的 AppData，既不覆盖个人 ~/.local/bin，也不注册/注销用户 PATH。
企业更新渠道只读其产品配置，默认关闭；不继承个人 JOYHOUSE_RELEASE_REPO。
企业服务并未因此自动部署。实际验收记录见企业仓库 docs/validation.md。

2026-11-14 本地候选核心 0.1.7 保留可选命理工作区导航，撤回 0.1.6 的默认装配与原生内置白名单，工作台为 0.4.7。
托管 profile 仅停用旧内置试验包 0.1.0/0.1.1；保留文件与数据，用户自行安装的 0.2.0 不受影响。
企业已固定新归档摘要并重新生成验证，仍只装配企业插件，不启用命理入口或继承命理服务凭据。
候选源码尚未提交，归档明确标记 `sourceDirty: true`；未发布公共核心包。
