# 迁移协议基线与回归入口

2026-11-12，本地执行：

```sh
node --test scripts/library-sync.test.mjs scripts/library-web.test.mjs scripts/library-identity.test.mjs
```

**11 项通过、0 失败、0 跳过**。合成数据覆盖两设备 CAS 冲突、历史/tombstone、隔离与撤销、配额、Cookie/CSRF、恢复副本、OAuth state/PKCE/重放、原凭据与身份双验证认领、跨 issuer 隔离。使用现有测试的临时库/模拟传输，未写线上用户资料。并不等于真实浏览器微信扫码或双桌面同步通过。

## 线上只读探针

`scripts/migration/probe-legacy.py` 在服务器上运行：7/7 通过，JSON key 结构被记录，不记录 Cookie、Bearer 或用户内容。

| GET | 预期与实际 |
| --- | --- |
| app `/api/health` | 200，`status=ok`、`application=joyhouse-lifeos` |
| cloud `/healthz` | 200，`ok=true`、`protocol=1` |
| app `/api/lifeos/devices` | 401，`error/ok` |
| app `/api/lifeos/device/status` | 401，`error/ok` |
| app `/api/cloud/v1/devices` | 401，`detail` |
| cloud `/web/api/session` | 401，`error` |
| cloud `/v1/vaults/m0-synthetic-vault/manifest` | 401，`error` |

这些是匿名边界探针，不是完整已认证协议录制；新适配层还须测试请求体、状态码、错误码、分页、游标、幂等与重试。

## 旧 Web / Capture 合成回归

| 范围 | 现有测试来源 | 本次状态 |
| --- | --- | --- |
| 旧 Web 会话/命令/上传 | 旧 Life OS `tests/web-lifeos.test.ts` | 7 项通过，真实隔离 PostgreSQL + Core SQLite |
| 旧设备配对、scope、训练/内容同步、AI 授权 | `tests/web-cloud.test.ts` | 7 项通过，模型传输模拟，无真实模型调用 |
| Capture 密文、设备 scope、key package、游标、幂等 | 旧 Cloud `tests/test_capture_inbox.py` | 1 项完整流程通过 |
| Capture 跨账号、相同设备/采集 ID 与撤销隔离 | 新增 `scripts/migration/capture-isolation-fixture.py` | 1 项通过；相同 ID 不串账号，撤销仅影响对应账号 |
| Capture 浏览器到桌面真实流程 | 旧 Cloud `scripts/capture-inbox-staging-gate.mjs` | 未执行，需隔离环境及合成授权 |

本机原先因 TCP `EPERM` 未能执行；现改为服务器上的专用临时环境：以 `nobody` 运行新 PostgreSQL 集群，仅开放私有 Unix socket，Web 测试使用随机 loopback HTTP 端口。未读取生产配置、未连接生产数据库、未修改旧源码。测试结束清理自己的进程、数据库和目录。资格证据见 [legacy-protocols.json](evidence/legacy-protocols.json)，复现见 [操作说明](legacy-protocol-runbook.md)。

2026-11-12 最终批次：**16 项通过（Web 14 + Capture 2），0 失败、0 跳过，清理通过**；总耗时 25.46 秒，含隔离环境准备，不能作为生产性能或 RTO 指标。

Web 使用当前本地工作树的 69 个来源文件，记录 HEAD、dirty 状态及摘要；它与线上 v7 有已知差异，因此不能称为部署源码完全一致验证。Capture 使用固定线上 release 的副本和现有 Python 依赖副本；不加载系统额外包，不等于新机器依赖重建通过。新增双账号测试检查同名设备、同名采集项不会串账号，跨账号删除拒绝，撤销 A 不影响 B；原测试只有一个账号，不能单凭它宣称已覆盖该边界。

Capture `tests/support.py` 会 TRUNCATE 所有 public 业务表。只能指向专门新建的合成测试数据库；**不能指向生产、开发或备份恢复库**。pytest 数据库不可用时会 skip，CI 必须把 skip 视为门禁未通过。
