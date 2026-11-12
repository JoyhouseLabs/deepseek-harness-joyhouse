# 源码与线上基线

## 旧 Life OS

- 路径：`/Users/joyhouse/workspace/joyhouse-lifeos`；HEAD `3490858b64ddcc524a7f2f88050f28e68f295b4e`。
- 工作树有 190 条状态记录，未执行 reset/clean/stash。
- 私有归档：`/Users/joyhouse/workspace/train-child/.migration-private/m0-20261112T112147`。
- 381 个 Git 跟踪或非忽略的未跟踪路径：380 个现存文件、1 个删除记录。保留二进制 diff、暂存区 diff/index、状态、路径/模式/内容摘要，以及验证通过的 `history.bundle`。
- 解压文件的摘要和模式全部通过；归档前后源文件与 Git 状态未变化。Git bundle 验证不等于已经重建完整暂存/未暂存工作树。
- 排除被忽略的依赖、构建、配置和用户数据；这不是用户整台电脑的备份，后续本地数据盘点不能省略。
- [归档摘要](evidence/source-archive.json)包含校验值，不含源代码或用户记录。

线上 Web release 为 `20261031-lifeos-web-v7-content-sync`。其 `source-manifest.json` 的 244 项对照当前旧仓库：224 项相同、20 项不同、0 项缺失。差异含 Core migration/content protocol、创作者/资料界面和桌面文件桥；**不能直接用本地目录覆盖生产发布**。[差异路径](evidence/source-diff.json)。这里只比较 manifest 覆盖的文件，不代表所有生产文件均已比对。

## 服务基线

| 服务 | 已核实工作路径/版本 | 当前责任 |
| --- | --- | --- |
| lifeos-web | `/opt/lifeos-web/releases/20261031-lifeos-web-v7-content-sync` | 旧 app 页面、Web 会话、设备配对与业务命令 |
| joyhouse-library-sync | `/opt/joyhouse-library-sync/releases/51d2dc9` | 云资料 SQLite writer、设备同步、资料网页 |
| joyhouse-cloud-capture | `/opt/joyhouse-cloud/staging/releases/2efe568d60b6` | `/oauth/` 和 `/api/cloud/`；路径名 staging 不代表没有线上流量 |
| joyhouse-cloud | `/opt/joyhouse-cloud/current` | 旧 Cloud/Market；完整依赖与实际对外入口待补齐 |
| island-api | `/opt/island/current` | Island 居民、场景与现有任务权威 |
| island-admin-api | `/opt/island/releases/20261111-story-workshop-v1` | Island 管理服务 |

以上六项在盘点时均为 active/running。旧 app 健康接口仍报 `web-v5-fitness-plans`，与 v7 发布指针不一致；新系统版本接口须返回实际构建 commit 和 release ID，不能靠健康页标签识别部署版本。

额外发现：`/Users/joyhouse/workspace/joyhouse-cloud` 已有独立 Python Cloud/Market 项目，HEAD `ed0ecc1e1739c7a88088658996a4fe5f696f9c42`，盘点时工作树干净、没有 Git remote。新 TS 云端优先使用独立名称 `joyhouse-lifeos-cloud`，创建前仍需检查组织仓库。旧项目作为 Capture/Market 兼容实现保留，不覆盖其目录。
