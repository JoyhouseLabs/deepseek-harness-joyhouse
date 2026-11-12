# M0 迁移实施记录

日期：2026-11-12。总入口：[完整迁移计划](../cloud-migration-plan.md)。

本批完成源代码保全、线上盘点、数据库/文件备份与隔离恢复、旧 Web/资料服务恢复启动、资料协议回归。**M0 尚未全部通过，未进入生产迁移或切流。**

| 交付 | 状态与证据 |
| --- | --- |
| [源码与发布基线](migration-baseline.md) | 已归档 380 个文件、保留 1 条删除记录和 Git 历史；生产 manifest 244 项与本地有 20 项差异 |
| [路由清单](route-inventory.md) | 实际 Nginx、auth/微信/旧 Market 的服务与数据库归属已核实；内部路由和完整服务恢复链仍待补齐 |
| [数据清单](data-inventory.md) | Web/Capture PostgreSQL、业务 SQLite、云资料及训练素材已盘点；未覆盖用户各台电脑本地数据 |
| [功能去留](feature-disposition.md) | 明确迁移/兼容/延期边界；新增云插件库是产品要求，尚未发布 |
| [恢复演练](restore-drill.md) | 原数据恢复 11.71 秒，Web/资料启动 1.31 秒；新增共享数据库恢复 7.53 秒；均不等于全站 RTO |
| [协议基线](protocol-fixtures.md) | 资料服务 11 项测试通过；线上 7 项只读探针通过；旧设备/Capture 完整合成回归仍待执行 |

下一批按以下顺序补齐 M0 门禁：

1. 为旧设备配对、训练/内容同步和 Capture 执行隔离 PostgreSQL 合成测试；固定依赖与构建产物来源。本机旧测试 runner 未成功启动监听端口，本次未把它计为通过。
2. auth（8000）= joyhouselabs-backend、微信（8100）= smart-study-api、旧 Market（18810）= joyhouse-cloud，依赖和数据库恢复已补齐；Redis 恢复、Python 依赖重建与服务启动仍未验证。
3. 建立 `(issuer, subject)` 与旧账户/设备/资料库的迁移映射验证。5 个资料库没有 `library_owners` 绑定，不能按名称自动认领；M2 仍需真实微信和双账号验收。
4. 盘点旧客户端与本地独有资料，确认按领域迁移的数据来源，不把线上空表认定为功能无人使用。

没有改生产配置、重启生产服务、切换 writer 或删除旧源码。备份保留在受限路径，不上传 GitHub；仓库只保存汇总、摘要和可重复执行的工具。M1 新仓库/骨架须在剩余门禁处理后开始；不要宣称全迁移完成。

插件盘点新增产物：[目录与只读包服务](../../services/plugin-catalog/README.md)，包含已核验发布包、中英文元数据、官方格式解析及自有 npm 协议。原版 Harness 0.2.2-rc.1 在 Linux CI 中已验证真实下载、安装启用、认证 HTTP 与卸载重装保留合成笔记；详见 [资格报告](evidence/plugin-registry-qualification.json)。这不覆盖跨版本回滚、发现页 UI、桌面平台或私有授权，也不替代上方旧服务迁移门禁。没有新增生产路由，新 TS 云端仓库仍未创建。
