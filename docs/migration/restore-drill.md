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
- 中央 auth/微信依赖数据库已补做隔离恢复（见下）；未启动恢复后的 auth/微信/Capture Python 服务，也未恢复 Redis 或验证一个全新服务器的完整依赖。
- 恢复启动使用当前服务器既有 Node 二进制；尚未覆盖机器丢失、异地备份、外部对象存储丢失及密钥灾备。
- 未验证真实微信登录、已有设备在恢复站重连、跨服务账号认领。不能把健康通过当作这些路径通过。
- 本次是恢复演练，不是执行生产回滚；新系统产生写入后不能简单回滚旧快照。

## 共享依赖数据库补充演练

目录：`/var/backups/joyhouse-migration/m0-shared-20261112T040626Z-02895ae0`；工具 `scripts/migration/backup-shared-dependencies.py --execute`。仅用于经核实的当前服务器，默认不执行。

`joyhouse`（216 张 public 表）与 `smartstudy`（183 张）已分别 dump 并还原到本次新建的随机数据库，pg_restore 无错误、public 表数一致、未验证约束数均为 0；临时库已清理。保留 7 份受保护配置文件的归档，未复制真实数据到本地或仓库。耗时 7.53 秒，[摘要](evidence/shared-restore.json)。

此次没有逐行比较、启动共享服务、恢复 Redis、调用微信或修改生产。不同数据库仍非同一原子时点，不能宣称全站灾备通过。
