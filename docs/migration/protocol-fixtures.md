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

## 剩余必需回归

| 范围 | 现有测试来源 | 本次状态 |
| --- | --- | --- |
| 旧 Web 会话/命令/上传 | 旧 Life OS `tests/web-lifeos.test.ts` | 已定位，未重新跑通 |
| 旧设备配对、scope、训练/内容同步、AI 授权 | `tests/web-cloud.test.ts` | 已定位，未重新跑通 |
| Capture 密文、设备 scope、key package、游标、幂等与跨用户隔离 | 旧 Cloud `tests/test_capture_inbox.py` | 已审阅隔离要求，未执行 |
| Capture 浏览器到桌面真实流程 | 旧 Cloud `scripts/capture-inbox-staging-gate.mjs` | 未执行，需隔离环境及合成授权 |

旧 Web runner 已复制到私有临时目录尝试，退出码 13，未完成 loopback 监听，报 unsettled top-level await；没有测试用例执行。补充最小 Node TCP 检查明确返回 `EPERM`。未改旧源码或清空其数据库。后续提供允许监听端口的隔离测试环境后再跑，不将跳过/未执行记作成功。

Capture `tests/support.py` 会 TRUNCATE 所有 public 业务表。只能指向专门新建的合成测试数据库；**不能指向生产、开发或备份恢复库**。pytest 数据库不可用时会 skip，CI 必须把 skip 视为门禁未通过。
