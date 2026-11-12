# 企业工作区接入

Joyhouse Work OS 共用本仓库的 Harness 运行时、桌面壳和导航，不维护第二套 Harness UI。
权威企业源码在相邻 `../joyhouse-workos`，先读其 AGENTS.md 与 docs/implementation.md。

`packages/joyhouse-dsh-workos` 是 `../joyhouse-workos/scripts/export-desktop.mjs` 生成的集成镜像。
修改企业功能时编辑主源码、运行其检查与导出，再运行本仓库 `pnpm check`。
来源清单可用主源码目录的 `node scripts/export-desktop.mjs --check` 校验。

`pnpm desktop:dev` 启动现有桌面；新增左侧“企业工作区”。可编辑保存本地调研草稿。
设置 Host 环境 JOYHOUSE_WORKOS_URL、JOYHOUSE_WORKOS_TOKEN 后重启，检查连接并明确确认才提交。
企业服务地址不得使用个人 Life OS API；Runtime Service 凭据只属于企业产品服务器。

当前是 E0 开发切片。原版 Harness 隔离安装与配置组合已通过，实际桌面和真实云端执行尚未验收。
企业服务器尚未部署；详细配置及后续门槛在独立源码 docs/service-setup.md。
