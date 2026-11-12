# M0 备份与恢复演练

执行日期 2026-11-12，生产服务器本地备份目录：

`/var/backups/joyhouse-migration/m0-20261112T032510Z-d36cb53c`

目录与文件受 umask 077 保护。真实数据库、私有配置、源代码归档均留在服务器；仅将不含实际行数据的计数和摘要写入 [report](evidence/restore-report.json)。备份包含敏感凭据，不能推送仓库或公开下载。

## 已执行

1. SQLite 在线 backup API：2 个业务库和 1 个资料库；每个目标检查完整性和外键，再复制到恢复路径并复核 SHA-256/计数。
2. PostgreSQL `pg_dump -Fc`：Web 与 Capture；`pg_restore --list` 后恢复到本次随机新建数据库，验证计数及约束。演练数据库随后删除，生产库不写入。
3. 其他数据文件与训练素材复制前后摘要一致；保留全部版本中的资料 BLOB。保留部署源代码和必要配置归档；依赖目录 node_modules/.venv 不包含在源码归档。
4. 解压已备份发布产物，使用恢复数据启动旧 Web 与资料服务：无生产凭据、无 OAuth/模型调用，在随机 loopback 端口以 postgres 系统用户运行。健康均 200，匿名私有读取均 401；进程和临时目录已清理。
5. Web 恢复账号 2、工作空间 2，未知账号工作空间 0。[服务启动报告](evidence/service-smoke.json)。

数据备份与恢复耗时 11.71 秒；服务冒烟 1.31 秒。该数据量很小，**不是全站恢复 RTO 或生产 SLA**。

## 可重复工具

- `scripts/migration/backup-restore-m0.py`：默认仅帮助；服务器上显式 `--execute` 才执行。
- `scripts/migration/restore-service-smoke.py BACKUP_DIRECTORY`：仅接受受控备份根下路径；使用随机隔离库，清理本次创建的资源。
- `scripts/migration/probe-legacy.py`：公网只读健康/匿名拒绝验证，不跟随重定向、不启动 OAuth。

运行前检查服务器、磁盘、部署路径、Node/PG 版本与脚本。脚本失败时保留备份及 report，不能据目录存在认定成功。摘要与还原计数仅是部分证据，正式迁移仍需字段级/领域级校验。

## 尚未覆盖的恢复能力

- 在线快照是**逐数据库一致**，不是跨 Web/Capture/SQLite 的共同原子时点。最终切换必须暂停相关 writer 或完成有边界的增量追平。
- 中央 auth/微信已补做隔离恢复启动与 Redis 重启完整性比较（见下）；Capture 另有合成协议测试。旧 Market 恢复启动、真实凭据/密钥/角色验证和全新服务器依赖重建仍未完成。
- 恢复启动使用当前服务器既有 Node 二进制；尚未覆盖机器丢失、异地备份、外部对象存储丢失及密钥灾备。
- 未验证真实微信登录、已有设备在恢复站重连、跨服务账号认领。不能把健康通过当作这些路径通过。
- 本次是恢复演练，不是执行生产回滚；新系统产生写入后不能简单回滚旧快照。

## 共享依赖数据库补充演练

目录：`/var/backups/joyhouse-migration/m0-shared-20261112T040626Z-02895ae0`；工具 `scripts/migration/backup-shared-dependencies.py --execute`。仅用于经核实的当前服务器，默认不执行。

`joyhouse`（216 张 public 表）与 `smartstudy`（183 张）已分别 dump 并还原到本次新建的随机数据库，pg_restore 无错误、public 表数一致、未验证约束数均为 0；临时库已清理。保留 7 份受保护配置文件的归档，未复制真实数据到本地或仓库。耗时 7.53 秒，[摘要](evidence/shared-restore.json)。

此次没有逐行比较、启动共享服务、恢复 Redis、调用微信或修改生产。不同数据库仍非同一原子时点，不能宣称全站灾备通过。

## 共享服务与 Redis 补充演练

上述数据库快照之后的独立一轮，证据目录：`/var/backups/joyhouse-migration/shared-runtime-93d8a532cddf`。操作说明见 [共享恢复 runbook](shared-recovery-runbook.md)，汇总见 [报告](evidence/shared-runtime-recovery.json)。

- 复制当前部署的 auth 260 个源码文件、微信 301 个源码文件及各自 Python 依赖，保留受限源码归档与完整文件清单摘要。未读取生产 `.env` 作为演练配置。
- 仅在独立 network/mount/PID namespaces 中创建新 PostgreSQL 集群，恢复 `joyhouse` 216 张表和 `smartstudy` 183 张表；未验证约束均为 0。`/run` 被遮蔽，没有外网或线上服务访问；后台任务只能作用于副本。
- 生产 Redis 7.0.15 的 RDB 快照为 86,000,150 字节，校验和通过。恢复后原子采样 11,877 个键，副本 SAVE/重启后逐键值、类型与绝对到期时间一致；比较期间到期消失数 0。包含 827 个无消费者组的 Stream。采样时 DB 0 为 11,874 个键、DB 3 为 3 个键；这是当时快照，不是实时计数。
- 两个应用的真实数据库模块均读到预期表数，cache 模块 PING 成功；各自 Uvicorn 健康 200、匿名 `/api/v1/auth/me` 返回 401。
- 临时进程、数据库和文件已清理，4 个相关生产服务保持 active；随后 7 个公网只读探针全部通过。

整次准备、复制、还原、两次 Redis 采样和服务检查耗时 299.77 秒，**不是服务启动耗时、全站 RTO 或 SLA**。演练用合成配置与临时 superuser 数据库角色，不证明原有密钥、生产角色最小权限或真实用户登录可恢复。复用现有依赖不等于从 lock 重建环境，旧 Market 仍待验证。

前两次尝试分别因临时 UID 缺少 NSS 映射、Redis Stream 尚无验证器而失败；均清理了临时资源，保留失败证据。最终脚本使用 namespace 内的临时 passwd/group 映射，并覆盖无 consumer group 的 Stream；非空 consumer group/PEL 与模块类型仍明确失败，不静默跳过。
