# 数据盘点与映射风险

2026-11-12 的计数快照，不代表实时用量；无用户内容、真实身份 ID、数据库凭据或设备 token。表级计数见 [恢复报告](evidence/restore-report.json)。

| 存储 | 盘点结果 | 迁移策略 |
| --- | --- | --- |
| PostgreSQL `lifeos_web_prod` | 2 个 Web 账号、3 个会话、0 个设备、1 项 AI 偏好及 1 项用量；共 7 张业务表 | 保留 issuer+subject 唯一映射，token hash、过期/撤销状态不升级为新权限 |
| 每账号 `life.db` | 2 个库，均有 40 条 migration；合计 1 条 note、1 个 library item、5 个 planned actions、1 个 goal、1 次 fitness check-in；content project/script 投影为空 | 单账号、分领域迁移，保留来源/版本/receipt；目标表为空不等于可删功能 |
| 云资料 `library.sqlite` | 5 个库、6 个设备、34 个历史版本、15 个 head；1 个 identity，0 个 library owner | **不得推断资料库所有权**。保留合法设备访问，账号认领须身份与原库凭据双验证 |
| PostgreSQL `joyhouse_cloud_capture` | 1 个 profile、1 个 device、1 个 cursor；capture item/key package/change 均为空；含 OAuth/Market 表 | 原密文协议与授权独立迁移，不从空 capture 表推断旧本地收件箱为空 |
| 训练素材 | 8 个文件，9,641,831 字节 | 内容摘要校验，历史训练定义引用保留 |
| 云资料附件 | `versions.data` BLOB 与历史同库；另有服务目录文件 | revision 与 blob 必须同批恢复；不能只搬最新 Markdown |

两个 Web 工作空间恢复后与 PostgreSQL 账号 ID 对应，未知账号工作空间数为 0。这只验证 Web 内部映射，**不证明跨 Web、Capture、资料库是同一个人**。

SQLite integrity_check、foreign_key_check 全部通过。PostgreSQL 两个库均完成 dump/restore，所有表计数与备份前后源库一致，恢复后未验证约束数为 0。未逐条证明所有领域语义关系、所有正文链接和所有用户目录路径有效。

未覆盖：各台电脑 Electron/Core、当前 Desktop 本地资料和创作者 SQLite、离线未上传附件、中央 auth 数据、旧 Cloud/Market 主数据库、用户设备密钥。库表名称相似不能直接合并；先建立来源 ID 到新空间 ID 的显式映射。含个人资料的实际行、设备令牌和映射明细只进私有迁移存储。
