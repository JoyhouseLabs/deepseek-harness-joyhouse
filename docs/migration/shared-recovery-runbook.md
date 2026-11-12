# 共享认证、微信与 Redis 恢复演练

工具：`scripts/migration/qualify-shared-recovery.py`。仅用于已盘点的当前服务器；默认显示帮助，显式 `--execute` 才执行。不要将它作为通用生产恢复或切流脚本。

## 运行边界

1. 验证已归档 `joyhouse`、`smartstudy` 的 dump SHA-256。复制部署中的 Python 源码及依赖；源码、完整文件清单与运行日志只留在服务器受限备份目录。
2. 使用 `redis-cli --rdb` 获取生产 Redis 的复制快照，运行 `redis-check-rdb` 验证校验和。这会请求 Redis 生成快照，需预留磁盘与写时复制内存；不对生产执行 SAVE、FLUSHDB 或恢复写入。
3. 创建独立 network、mount、PID namespaces，只启用 loopback；遮蔽 `/run`，避免访问宿主 PostgreSQL 等 Unix socket。临时 UID 的 passwd/group 映射仅在 mount namespace 中存在，不创建宿主账户。
4. 在 namespace 内启动全新 PostgreSQL 集群、恢复后的 Redis 和服务副本。应用使用合成配置、临时上传目录和测试签名密钥，不加载生产 `.env`。后台定时任务可能运行，但无外网访问，无法连接线上数据库、模型、邮件或微信。
5. Redis 对每个存活 key 原子读取类型、值和绝对到期时间；对 hash/set 规范排序，对结果计算摘要。仅在副本执行 SAVE，再重启副本，逐项比较；检查期间按原时间过期的 key 可消失，其他缺失、额外 key、值或 TTL 改变必须失败。遇到尚未覆盖的数据类型必须失败，不静默跳过。
6. 通过各应用实际数据库/cache 模块检查恢复表数与 Redis PING；真实启动 Uvicorn，检查健康和匿名身份读取的拒绝响应。两项服务独立记录，任一失败即整次失败。
7. 退出 namespace 终止所属进程，删除临时集群和副本。核对生产服务仍 active，再独立运行公网只读探针。

## 执行

先检查服务器身份、可用空间、内存、共享备份和当前脚本；本脚本固定了已核验的路径与摘要。路径或运行版本变化时重新盘点，不通过删除断言绕过。

```bash
python3 scripts/migration/qualify-shared-recovery.py --help
scp scripts/migration/qualify-shared-recovery.py root@116.62.105.150:/var/backups/joyhouse-migration/qualify-shared-recovery.py
ssh root@116.62.105.150 'python3 /var/backups/joyhouse-migration/qualify-shared-recovery.py --execute'
```

结果输出服务器上的新证据目录。仅复制经过检查的 `report.json` 到仓库；RDB、源码、依赖清单、配置和详细日志不能上传。失败日志保留，不能把“生成了备份目录”当作验收通过。

## 不覆盖的能力

- 本次复用已部署依赖，未证明新机器从 lock 重建环境，也未证明异地备份可取回。
- 临时数据库角色是演练集群的 superuser，不能证明生产最小权限、密钥解密与已有凭据恢复正确。
- 未进行真实微信扫码、OAuth 回调、跨服务账户绑定、原设备重连、模型调用或消息发送。
- 尚未启动恢复后的旧 Market 服务。不同数据库与 Redis 的快照时点独立，不能当作共同事务快照。
- Redis 比较覆盖 string/hash/list/set/zset 的值及到期时间，以及没有 consumer group 的 stream 条目与逻辑元数据。非空 consumer group/PEL、模块自定义类型等须补专用验证后才能接受，当前脚本会拒绝。
- 健康检查、缓存 PING 与匿名拒绝不是完整业务事务或全站 RTO；生产路由、writer 和部署配置保持原状。
