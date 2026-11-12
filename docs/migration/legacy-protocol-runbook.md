# 旧协议隔离验证

这套工具验证迁移前的既有行为，不部署新服务、不迁移账号或替换旧代码。源码、临时测试包和完整诊断留在受限目录；仓库仅保存工具、公共测试依赖锁和无用户内容的结果摘要。

## 来源与边界

- Web：从旧 Life OS 当前工作树读取两个原始测试，显式将内部包解析到 `src`，避免混入过期 `dist`。打包 14 项测试和 SQLite worker，记录所用 69 个源文件的内容摘要、旧 HEAD 和 dirty 状态。沿用既有 HTML 构建文件，仅验证服务返回，不代表浏览器界面验收。
- Capture：复制服务器固定 release `2efe568d60b6` 的 Python 源码和原始测试，再加入本仓库的双账号隔离测试；不修改线上目录。
- Python 依赖：复制现有部署环境的 site-packages 和 `runtime-protocol/joyhousebot` 源码到临时目录。使用 `python -S` 与受控 `PYTHONPATH`，不加载系统额外包或 editable `.pth`。这验证现有部署依赖的副本，不等于按 lock 在新机器重建成功。
- 测试工具：Vitest 3.2.7 使用本目录对应的 `scripts/migration/web-test-package-lock.json` 与 `npm ci --ignore-scripts`；pytest 从已安装、审核过的纯 Python 包导出并核对整个工具包 SHA-256。当前实测 pytest 9.1.1、pluggy 1.6.0、iniconfig 2.3.0、packaging 26.3、pygments 2.20.0。

## 本机准备

从桌面仓库运行，输出目录与文件必须是新路径：

```sh
node scripts/migration/prepare-legacy-protocol.mjs \
  /Users/joyhouse/workspace/joyhouse-lifeos \
  /private/tmp/m0-web-new

/Users/joyhouse/workspace/joyhouse-cloud/.venv/bin/python \
  scripts/migration/prepare-legacy-pytest.py /private/tmp/m0-pytest-new.tgz
```

使用 Python 打包 Web 输出，避免 macOS tar 自动加入 `._*` AppleDouble 文件。服务端也会拒绝这种归档，防止二进制元数据被误发现为测试：

```sh
python3 - <<'PY'
from pathlib import Path
import tarfile
source = Path('/private/tmp/m0-web-new')
output = Path('/private/tmp/m0-web-new.tgz')
assert not output.exists()
with tarfile.open(output, 'w:gz') as archive:
    for path in sorted(source.rglob('*')):
        if path.is_file():
            assert not path.is_symlink() and not path.name.startswith('._')
            archive.add(path, arcname=str(path.relative_to(source)), recursive=False)
PY
```

分别计算 Web 包、pytest 工具包和测试 lock 的 SHA-256。仅上传这两个包、测试 lock、`qualify-legacy-protocols.py` 和 `capture-isolation-fixture.py`；后两者必须在同一目录。服务器接收目录预先设为 root 所有的 0700，输入文件为 0600；不要把私有源码包留在可公开读取的临时路径。不要上传整个旧项目或个人工作树归档。

## 服务器执行

脚本只适用于已核实的当前服务器布局。运行前查看文件顶部的固定 Node/Python/PG/Capture 路径，不能随意替换为生产数据库连接。

```sh
python3 qualify-legacy-protocols.py WEB_ARCHIVE \
  --sha256 WEB_SHA256 \
  --pytest-archive PYTEST_ARCHIVE --pytest-sha256 PYTEST_SHA256 \
  --test-lock WEB_TEST_LOCK --lock-sha256 LOCK_SHA256
```

脚本由 root 准备目录后，以 `nobody` 运行依赖安装、测试及全新 PostgreSQL 16 实例。PostgreSQL 关闭 TCP，仅使用该次 0700 临时目录内的 Unix socket；`m0_web` 和 `m0_capture` 从空库创建。不给进程传生产环境变量、账号、模型 Key 或 OAuth 配置。

Web 和 Capture 独立执行并保留结果。任何失败、跳过、测试数量不符或清理失败均使门禁失败。Capture 原测试会 TRUNCATE 表，**只能在脚本创建的新集群中运行，不能改为生产、开发或备份恢复库**。

完整日志与 JUnit/JSON 报告保存在 `/var/backups/joyhouse-migration/protocol-<随机值>/`，权限 0700。运行结束停止临时 PG 并清理测试目录；不能把目录存在或部分断言通过当作整批成功。

2026-11-12 最终结果：Web 14 + Capture 2 项通过，零失败/跳过，清理通过。输入包已归档到最终报告目录的受限 `inputs/`。公开到仓库的证据见 [legacy-protocols.json](evidence/legacy-protocols.json)。实际微信授权、Chrome 到桌面流程、跨服务身份映射、Redis/共享服务灾备和旧客户端本地数据仍需单独验收。
